import { useEffect, useRef, useState } from "react";
import { SavedAddress } from "../api";
import { CommuteResult, University } from "../types/university";
import { isMapImageBlocked, loadNaverMaps } from "../utils/naverMaps";
import { CameraView, flyTo, viewOfPoints } from "../utils/mapCamera";
import { fullUniversityName, shortUniversityName } from "../utils/universityName";
import { isMobile } from "../hooks/useMobile";

declare global {
    interface Window {
        naver: any;
        navermap_authFailure?: () => void;
    }
}

// 네이버 지도는 인증에 실패하면 window.naver.maps 를 null 로 바꾼다.
// 그 상태에서 지도 API를 부르면 앱 전체가 하얗게 죽으므로, 쓰기 전에 항상 확인한다.
const mapsAvailable = () => !!window.naver?.maps;

interface MapContainerProps {
    homeLocation: { lat: number; lng: number } | null;
    homeLabel?: string; // 기준 지점에 이름을 붙일 때 (대학에서 동네를 찾을 때의 학교)
    universities: University[];
    commuteResults: CommuteResult[] | null;
    selectedUniversityId: string | null;
    nameSelected: boolean; // 고른 학교 이름을 핀 아래에 적는다. 시트에 이름이 있으면 필요 없다
    onSelectUniversity?: (id: string) => void;
    onMapClick?: () => void;
    maxMinutes: number;
    labelCount: number; // 가까운 순으로 이만큼만 핀에 시간을 적는다
    savedAddresses?: SavedAddress[];
    favoriteUniversityIds?: Set<string>;
}

const CITY_HALL = { lat: 37.5665, lng: 126.978 };
const HOME_ZOOM = 11;
const SCHOOL_ZOOM = 15; // 학교와 주변 역이 함께 보이는 배율
// 저장 주소를 그대로 검색하면 좌표가 사실상 같다 — 집 마커를 겹쳐 그리지 않고 별 하나로만 표시한다.
const SAME_POINT_EPSILON = 0.0002; // 약 22m

// 지도는 화면 전체에 깔려 있고 그 위에 시트나 카드가 떠 있다. 가려지지 않는 안쪽만 쓴다.
function visiblePadding() {
    if (!isMobile()) return { top: 50, right: 60, bottom: 60, left: 360 + 50 };
    // 시트를 다 펼치면 지도가 거의 안 보이니, 반쯤 펼친 때와 같은 자리에 맞춘다.
    const sheet = Math.min(Number(document.getElementById("sheet")?.dataset.height ?? 0), window.innerHeight * 0.6);
    return { top: 100, right: 36, bottom: sheet + 44, left: 36 };
}

// 핀이 겹치면 숫자를 읽을 수 없으니, 가까운 학교부터 자리를 주고 겹치는 핀은 작은 점으로 줄인다.
// 작은 점이 숫자를 가리지 않게 숫자 핀을 앞에 둔다.
function arrangePins(root: HTMLElement, markers: Map<number, any>) {
    const center = (el: Element) => {
        const box = el.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2, r: box.width / 2 };
    };
    const taken = Array.from(root.querySelectorAll(".pin-home, .pin[data-selected]")).map(center);
    Array.from(root.querySelectorAll<HTMLElement>(".pin[data-rank]"))
        .sort((a, b) => Number(a.dataset.rank) - Number(b.dataset.rank))
        .forEach((el) => {
            const pin = center(el);
            const overlaps = taken.some((t) => Math.hypot(t.x - pin.x, t.y - pin.y) < t.r + pin.r - 2);
            el.toggleAttribute("data-small", overlaps);
            const rank = Number(el.dataset.rank);
            markers.get(rank)?.setZIndex(overlaps ? 150 : 600 - rank);
            if (!overlaps) taken.push(pin);
        });
}

// 학사모 — 관심 대학과, 시간을 아직 모르는데 고른 학교에 넣는다.
const GRADUATION_CAP =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="white" aria-hidden><path d="M12 3 1 8.5l11 5.5 9-4.5V16h2V8.5L12 3zM5 13.2V17c0 1.7 3.1 3 7 3s7-1.3 7-3v-3.8l-7 3.5-7-3.5z"/></svg>';

const MapContainer = ({
    homeLocation,
    homeLabel,
    universities,
    commuteResults,
    selectedUniversityId,
    nameSelected,
    onSelectUniversity,
    onMapClick,
    maxMinutes,
    labelCount,
    savedAddresses,
    favoriteUniversityIds,
}: MapContainerProps) => {
    const mapElement = useRef<HTMLDivElement | null>(null);
    const stopCamera = useRef<() => void>(() => {});
    const mapRef = useRef<any>(null);
    const markersRef = useRef<any[]>([]);
    const infoWindowRef = useRef<any>(null);
    const listenersRef = useRef<any[]>([]);
    const listedMarkers = useRef(new Map<number, any>());
    const placedRef = useRef(false);
    const drawnResults = useRef<CommuteResult[] | null>(null);
    const drawnSelection = useRef<string | null>(null);
    const [mapReady, setMapReady] = useState(false);
    const [imageBlocked, setImageBlocked] = useState(false);
    // 지도 init effect는 한 번만 돌기 때문에 최신 콜백을 ref로 넘겨준다.
    const onMapClickRef = useRef(onMapClick);
    onMapClickRef.current = onMapClick;
    const [loadError, setLoadError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        let mapClickHandle: any = null;
        // 인증 실패 시 지도 영역만 안내 문구로 바꾸고, 결과 리스트 등 나머지 UI는 그대로 쓰게 둔다.
        window.navermap_authFailure = () => {
            if (!cancelled) setLoadError("네이버 지도 인증 실패");
        };
        loadNaverMaps()
            .then(() => {
                if (cancelled || !mapElement.current || !mapsAvailable()) return;
                const map = new window.naver.maps.Map(mapElement.current, {
                    center: new window.naver.maps.LatLng(CITY_HALL.lat, CITY_HALL.lng),
                    zoom: HOME_ZOOM,
                    // 모바일은 두 손가락으로 확대하므로 버튼을 두지 않는다.
                    zoomControl: !isMobile(),
                    zoomControlOptions: {
                        style: window.naver.maps.ZoomControlStyle.SMALL,
                        position: window.naver.maps.Position.TOP_RIGHT,
                    },
                });
                mapRef.current = map;
                infoWindowRef.current = new window.naver.maps.InfoWindow({
                    content: "",
                    borderWidth: 0,
                    backgroundColor: "transparent",
                    disableAnchor: true,
                    pixelOffset: new window.naver.maps.Point(0, -10),
                });
                // 확대·이동이 끝날 때마다 숫자를 적을 핀을 다시 고른다.
                window.naver.maps.Event.addListener(map, "idle", () => {
                    if (mapElement.current) arrangePins(mapElement.current, listedMarkers.current);
                });
                mapClickHandle = window.naver.maps.Event.addListener(map, "click", () => {
                    onMapClickRef.current?.();
                });
                setMapReady(true);
                isMapImageBlocked().then((blocked) => {
                    if (!cancelled) setImageBlocked(blocked);
                });
            })
            .catch((err: Error) => {
                if (!cancelled) setLoadError(err.message);
            });
        return () => {
            cancelled = true;
            if (mapClickHandle && mapsAvailable()) {
                window.naver.maps.Event.removeListener(mapClickHandle);
            }
            if (infoWindowRef.current && mapsAvailable()) {
                infoWindowRef.current.close();
            }
        };
    }, []);

    // 슬라이더가 움직여도 보이는 대학이 그대로면 핀을 다시 그리지 않는다. 매분 다시 그리면 지도가 깜빡인다.
    const visibleCount = (commuteResults ?? []).filter((r) => r.duration_minutes <= maxMinutes).length;

    useEffect(() => {
        if (!mapReady || !mapRef.current || !mapsAvailable()) return;

        listenersRef.current.forEach((h) => window.naver.maps.Event.removeListener(h));
        listenersRef.current = [];
        markersRef.current.forEach((marker) => marker.setMap(null));
        markersRef.current = [];
        if (infoWindowRef.current) {
            infoWindowRef.current.close();
        }
        listedMarkers.current.clear();
        // 새 결과가 나왔을 때만 핀이 하나씩 나타난다. 고르거나 저장할 때마다 움직이면 어지럽다.
        const isNew = drawnResults.current !== commuteResults;
        drawnResults.current = commuteResults;
        const justSelected = drawnSelection.current !== selectedUniversityId;
        drawnSelection.current = selectedUniversityId;

        const map = mapRef.current;
        const resultById = new Map(
            (commuteResults ?? []).map((r) => [r.university_id, r])
        );
        // 순위 패널과 같은 기준(최대 시간 이내, 가까운 순)으로 등수를 매긴다.
        const rankById = new Map(
            (commuteResults ?? [])
                .filter((r) => r.duration_minutes <= maxMinutes)
                .sort((a, b) => a.duration_minutes - b.duration_minutes)
                .map((r, i) => [r.university_id, i + 1])
        );

        // 현재 위치가 저장 주소와 겹치면 집 마커는 생략하고 별 하나로만 표시한다.
        const homeIsSaved =
            !!homeLocation &&
            (savedAddresses ?? []).some(
                (s) =>
                    s.lat !== null &&
                    s.lng !== null &&
                    Math.abs(s.lat - homeLocation.lat) < SAME_POINT_EPSILON &&
                    Math.abs(s.lng - homeLocation.lng) < SAME_POINT_EPSILON
            );

        if (homeLocation && !homeIsSaved) {
            const name = homeLabel ? `<div class="pin-name">${homeLabel}</div>` : "";
            const homeMarker = new window.naver.maps.Marker({
                position: new window.naver.maps.LatLng(homeLocation.lat, homeLocation.lng),
                map,
                icon: {
                    content: `<div class="pin-home">${name}</div>`,
                    anchor: new window.naver.maps.Point(9, 9),
                },
                zIndex: 1000,
            });
            markersRef.current.push(homeMarker);
        }

        // 핀 끝을 좌표에 맞춘다. 저장 주소가 현재 위치와 겹칠 땐 집 마커를 안 그리므로
        // 이 별 하나가 그 지점을 대표한다.
        (savedAddresses ?? []).forEach((saved) => {
            if (saved.lat === null || saved.lng === null) return;

            const savedMarker = new window.naver.maps.Marker({
                position: new window.naver.maps.LatLng(saved.lat, saved.lng),
                map,
                title: saved.address,
                icon: {
                    content: `<div style="position:relative;width:20px;height:25px"><div style="display:flex;align-items:center;justify-content:center;width:20px;height:20px;background:#17191C;border:2px solid white;border-radius:9999px;box-shadow:0 1px 3px rgba(0,0,0,0.3);color:white;font-size:10px;line-height:1">★</div><div style="position:absolute;top:19px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-top:6px solid white"></div></div>`,
                    anchor: new window.naver.maps.Point(10, 25),
                },
                zIndex: 900,
            });
            markersRef.current.push(savedMarker);
        });

        universities.forEach((uni) => {

            const result = resultById.get(uni.id);
            const isFavorite = favoriteUniversityIds?.has(uni.id) ?? false;
            // 관심 대학은 시간 필터에 걸려도 계속 보여준다 — 표시가 목적이라 사라지면 의미가 없다.
            if (result && result.duration_minutes > maxMinutes && !isFavorite) return;

            const isSelected = uni.id === selectedUniversityId;

            const rank = rankById.get(uni.id);
            const isListed = rank !== undefined && rank <= labelCount;

            // 숫자 핀, 학사모 핀, 작은 점 가운데 하나. 고른 학교는 크고 초록이다.
            const text = result && (isListed || isSelected) ? result.duration_minutes : isFavorite || isSelected ? GRADUATION_CAP : "";
            const size = isSelected ? 40 : 28;
            const motion = isSelected ? (justSelected ? "pin-pop" : "") : isNew && isListed ? "pin-in" : "";
            const attributes = isSelected ? "data-selected" : text === "" ? "data-small" : isListed ? `data-rank="${rank}"` : "";
            const name = isSelected && nameSelected ? `<div class="pin-name">${shortUniversityName(uni.id, uni.name)}</div>` : "";

            const marker = new window.naver.maps.Marker({
                position: new window.naver.maps.LatLng(uni.lat, uni.lng),
                map,
                title: uni.name,
                icon: {
                    content: `<div class="pin ${motion}" ${attributes}><span style="animation-delay:${Math.min((rank ?? 1) - 1, 12) * 45}ms">${text}</span>${name}</div>`,
                    anchor: new window.naver.maps.Point(size / 2, size / 2),
                },
                zIndex: isSelected ? 999 : isListed ? 600 - rank : isFavorite ? 500 : result ? 200 : 100,
            });

            // 마우스를 올리면 이름을 보여준다. 손가락으로 누를 때는 필요 없다.
            if (!isSelected && window.matchMedia("(hover: hover)").matches) {
                const label = fullUniversityName(uni.id, uni.name) + (result ? ` ${result.duration_minutes}분` : "");
                listenersRef.current.push(
                    window.naver.maps.Event.addListener(marker, "mouseover", () => {
                        infoWindowRef.current?.setContent(`<div class="pin-name" style="position:static;transform:none">${label}</div>`);
                        infoWindowRef.current?.open(mapRef.current, marker);
                    }),
                    window.naver.maps.Event.addListener(marker, "mouseout", () => infoWindowRef.current?.close())
                );
            }

            if (onSelectUniversity) {
                const selectHandle = window.naver.maps.Event.addListener(marker, "click", () => {
                    onSelectUniversity(uni.id);
                });
                listenersRef.current.push(selectHandle);
            }

            markersRef.current.push(marker);
            if (isListed && !isSelected) listedMarkers.current.set(rank, marker);
        });
        requestAnimationFrame(() => mapElement.current && arrangePins(mapElement.current, listedMarkers.current));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, homeLocation, homeLabel, universities, commuteResults, selectedUniversityId, nameSelected, onSelectUniversity, visibleCount, labelCount, savedAddresses, favoriteUniversityIds]);

    const moveCamera = (view: CameraView) => {
        stopCamera.current();
        stopCamera.current = flyTo(mapRef.current, view, mapElement.current!.getBoundingClientRect());
    };

    // 출발지와 목록에 보이는 대학이 한눈에 들어오는 위치. 아직 결과가 없으면 서울 전체를 보여준다.
    const showOverview = () => {
        const size = mapElement.current!.getBoundingClientRect();
        if (!homeLocation) {
            const view = viewOfPoints(mapRef.current, [CITY_HALL], size, visiblePadding(), HOME_ZOOM);
            // 처음 열 때는 움직이지 않고 제자리에서 시작한다.
            if (placedRef.current) moveCamera(view);
            else mapRef.current.setCenter(view.center);
            placedRef.current = true;
            return;
        }
        if (!commuteResults) return; // 계산하는 동안에는 보던 곳에 머문다
        placedRef.current = true;
        const uniById = new Map(universities.map((u) => [u.id, u]));
        const listed = commuteResults
            .filter((r) => r.duration_minutes <= maxMinutes)
            .sort((a, b) => a.duration_minutes - b.duration_minutes)
            .slice(0, labelCount)
            .flatMap((r) => uniById.get(r.university_id) ?? []);
        moveCamera(viewOfPoints(mapRef.current, [homeLocation, ...listed], size, visiblePadding(), 14));
    };

    // 새 결과가 나오거나 "더 보기"를 누르면 전체를 보여준다.
    // 슬라이더를 움직일 때마다 지도가 튀면 어지러우니 maxMinutes는 의존성에서 뺀다.
    useEffect(() => {
        if (!mapReady || !mapRef.current || !mapsAvailable()) return;
        showOverview();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, homeLocation, commuteResults, universities, labelCount]);

    // 학교를 고르면 그 학교로 날아가 확대하고, 선택을 풀면 전체로 돌아온다.
    // 핀을 그리는 effect와 나눠야 슬라이더를 움직이거나 저장할 때 지도가 따라 움직이지 않는다.
    const hadSelection = useRef(false);
    useEffect(() => {
        if (!mapReady || !mapRef.current || !mapsAvailable()) return;
        const uni = universities.find((u) => u.id === selectedUniversityId);
        if (uni) {
            const size = mapElement.current!.getBoundingClientRect();
            moveCamera(viewOfPoints(mapRef.current, [uni], size, visiblePadding(), SCHOOL_ZOOM));
        } else if (hadSelection.current) {
            showOverview();
        }
        hadSelection.current = !!uni;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, selectedUniversityId, universities]);

    // 날아가는 중에 직접 지도를 만지면 멈춘다.
    useEffect(() => {
        const element = mapElement.current;
        if (!element) return;
        const stop = () => stopCamera.current();
        element.addEventListener("pointerdown", stop, true);
        element.addEventListener("wheel", stop, { capture: true, passive: true });
        return () => {
            stop();
            element.removeEventListener("pointerdown", stop, true);
            element.removeEventListener("wheel", stop, true);
        };
    }, []);

    if (loadError) {
        return (
            <div className="flex h-full w-full flex-col items-center gap-3 bg-fill px-6 pt-[25dvh] text-center md:pl-[384px]">
                <p>지도를 불러오지 못했어요. ({loadError})</p>
                <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="h-11 rounded-lg border border-line bg-white px-4 font-semibold"
                >
                    다시 시도
                </button>
            </div>
        );
    }

    return (
        <div className="relative h-full w-full bg-fill">
            {!mapReady && (
                <p className="absolute inset-x-0 top-1/4 text-center md:pl-[360px]">지도 불러오는 중</p>
            )}
            <div ref={mapElement} className={`isolate h-full w-full transition-opacity duration-500 ${mapReady ? "" : "opacity-0"}`} />
            {imageBlocked && (
                <p role="status" className="enter absolute inset-x-4 top-[84px] z-10 rounded-2xl bg-white px-4 py-3 shadow-lg md:left-[376px] md:right-auto md:top-4">
                    브라우저가 배경 지도를 막고 있어요.
                    <br />이 사이트만 추적 방지를 끄고 새로고침해 주세요.
                </p>
            )}
        </div>
    );
};

export default MapContainer;
