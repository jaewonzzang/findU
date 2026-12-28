import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { SavedAddress } from "../api";
import { CommuteResult, University } from "../types/university";
import { isMapImageBlocked, loadNaverMaps } from "../utils/naverMaps";
import { CameraView, flyTo, viewOfPoints } from "../utils/mapCamera";
import { fullUniversityName, shortUniversityName } from "../utils/universityName";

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
    onSelectUniversity?: (id: string) => void;
    onMapClick?: () => void;
    maxMinutes: number;
    labelCount: number; // 가까운 순으로 이만큼만 이름표를 붙인다
    savedAddresses?: SavedAddress[];
    favoriteUniversityIds?: Set<string>;
}

export interface MapContainerHandle {
    resetView: () => void;
}

// tailwind.config.cjs의 sub, accent, ink와 같은 값. 핀은 HTML 문자열이라 클래스 대신 직접 쓴다.
const NEUTRAL_COLOR = "#565B63";
const ACCENT_COLOR = "#00804A";
const INK_COLOR = "#17191C";
const SCHOOL_ZOOM = 15; // 학교와 주변 역이 함께 보이는 배율
// 저장 주소를 그대로 검색하면 좌표가 사실상 같다 — 집 마커를 겹쳐 그리지 않고 별 하나로만 표시한다.
const SAME_POINT_EPSILON = 0.0002; // 약 22m

// 모바일 결과 시트가 지금 덮고 있는 높이. 접었으면 그만큼 지도를 넓게 쓴다.
const isMobile = () => !window.matchMedia("(min-width: 768px)").matches;
const sheetHeight = () =>
    isMobile() ? document.getElementById("results-sheet")?.getBoundingClientRect().height ?? 0 : 0;

// 이름표가 겹치면 읽을 수 없으니, 가까운 학교부터 자리를 주고 겹치는 이름표는 숨긴다.
function arrangeLabels(root: HTMLElement) {
    const labels = Array.from(root.querySelectorAll<HTMLElement>(".findu-label")).sort(
        (a, b) => Number(a.dataset.rank) - Number(b.dataset.rank)
    );
    const taken = Array.from(root.querySelectorAll(".findu-keep")).map((el) => el.getBoundingClientRect());
    labels.forEach((el) => {
        const box = el.getBoundingClientRect();
        const overlaps = taken.some(
            (t) => box.left < t.right && box.right > t.left && box.top < t.bottom && box.bottom > t.top
        );
        el.style.visibility = overlaps ? "hidden" : "visible";
        if (!overlaps) taken.push(box);
    });
}

// 학사모 — 관심 대학 마커 안에 넣는다.
const GRADUATION_CAP =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="white" aria-hidden><path d="M12 3 1 8.5l11 5.5 9-4.5V16h2V8.5L12 3zM5 13.2V17c0 1.7 3.1 3 7 3s7-1.3 7-3v-3.8l-7 3.5-7-3.5z"/></svg>';

const MapContainer = forwardRef<MapContainerHandle, MapContainerProps>(({
    homeLocation,
    homeLabel,
    universities,
    commuteResults,
    selectedUniversityId,
    onSelectUniversity,
    onMapClick,
    maxMinutes,
    labelCount,
    savedAddresses,
    favoriteUniversityIds,
}, ref) => {
    const mapElement = useRef<HTMLDivElement | null>(null);
    const stopCamera = useRef<() => void>(() => {});
    const mapRef = useRef<any>(null);
    const markersRef = useRef<any[]>([]);
    const infoWindowRef = useRef<any>(null);
    const openInfoIdRef = useRef<string | null>(null);
    const pinnedIdRef = useRef<string | null>(null);
    const listenersRef = useRef<any[]>([]);
    const [mapReady, setMapReady] = useState(false);
    const [imageBlocked, setImageBlocked] = useState(false);
    // 지도 init effect는 한 번만 돌기 때문에 최신 콜백을 ref로 넘겨준다.
    const onMapClickRef = useRef(onMapClick);
    onMapClickRef.current = onMapClick;
    const [loadError, setLoadError] = useState<string | null>(null);

    useImperativeHandle(ref, () => ({
        resetView: () => {
            if (mapRef.current && mapsAvailable()) {
                stopCamera.current();
                mapRef.current.setCenter(new window.naver.maps.LatLng(37.5665, 126.9780));
                mapRef.current.setZoom(11);
            }
            if (infoWindowRef.current) {
                infoWindowRef.current.close();
                openInfoIdRef.current = null;
                pinnedIdRef.current = null;
            }
        },
    }), []);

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
                    center: new window.naver.maps.LatLng(37.5665, 126.9780),
                    zoom: 11,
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
                    pixelOffset: new window.naver.maps.Point(0, -8),
                });
                // 확대·이동이 끝날 때마다 이름표 자리를 다시 잡는다.
                window.naver.maps.Event.addListener(map, "idle", () => {
                    if (mapElement.current) arrangeLabels(mapElement.current);
                });
                mapClickHandle = window.naver.maps.Event.addListener(map, "click", () => {
                    if (infoWindowRef.current && (openInfoIdRef.current || pinnedIdRef.current)) {
                        infoWindowRef.current.close();
                        openInfoIdRef.current = null;
                        pinnedIdRef.current = null;
                    }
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
            openInfoIdRef.current = null;
            pinnedIdRef.current = null;
        }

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
            const name = homeLabel
                ? `<div class="findu-keep" style="position:absolute;top:18px;left:50%;transform:translateX(-50%);background:${INK_COLOR};padding:1px 5px;border-radius:3px;font-size:12px;font-weight:500;color:white;white-space:nowrap">${homeLabel}</div>`
                : "";
            const homeMarker = new window.naver.maps.Marker({
                position: new window.naver.maps.LatLng(homeLocation.lat, homeLocation.lng),
                map,
                icon: {
                    content:
                        `<div style="position:relative"><div class="findu-keep" style="box-sizing:border-box;background:${INK_COLOR};width:14px;height:14px;border-radius:9999px;border:2px solid white;box-shadow:0 0 0 1px ${INK_COLOR}"></div>${name}</div>`,
                    anchor: new window.naver.maps.Point(7, 7),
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
                    content: `<div style="position:relative;width:20px;height:25px"><div style="display:flex;align-items:center;justify-content:center;width:20px;height:20px;background:${INK_COLOR};border:2px solid white;border-radius:9999px;box-shadow:0 1px 3px rgba(0,0,0,0.3);color:white;font-size:10px;line-height:1">★</div><div style="position:absolute;top:19px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-top:6px solid white"></div></div>`,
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

            const color = result ? ACCENT_COLOR : NEUTRAL_COLOR;
            const size = isSelected ? 16 : isListed ? 12 : 8;

            // 관심 대학은 점 대신 학사모 마커로 바꾼다. 투명한 테두리는 작은 점을 누르기 쉽게 한다.
            const dot = isFavorite
                ? `<div style="display:flex;align-items:center;justify-content:center;width:22px;height:22px;background:${color};border:2px solid white;border-radius:9999px;box-shadow:0 2px 8px rgba(0,0,0,0.3);cursor:pointer">${GRADUATION_CAP}</div>`
                : `<div class="findu-keep" style="box-sizing:border-box;background:${color};width:${size}px;height:${size}px;border-radius:9999px;border:1.5px solid white;cursor:pointer"><div style="position:absolute;inset:-10px"></div></div>`;

            const iconSize = isFavorite ? 22 : size;
            const labelTop = isFavorite ? 25 : size + 3;
            const positionedLabel = result && isListed && !isSelected
                ? `<div class="findu-label" data-rank="${rank ?? 99}" style="visibility:hidden;position:absolute;top:${labelTop}px;left:50%;transform:translateX(-50%);background:white;padding:1px 5px;border-radius:3px;font-size:12px;font-weight:500;color:${INK_COLOR};box-shadow:0 0 0 1px #DFE2E6;white-space:nowrap">${shortUniversityName(uni.id, uni.name)} ${result.duration_minutes}분</div>`
                : "";

            const marker = new window.naver.maps.Marker({
                position: new window.naver.maps.LatLng(uni.lat, uni.lng),
                map,
                title: uni.name,
                icon: {
                    content: `<div style="position:relative">${dot}${positionedLabel}</div>`,
                    anchor: new window.naver.maps.Point(iconSize / 2, iconSize / 2),
                },
                zIndex: isSelected ? 999 : isFavorite ? 500 : result ? 200 : 100,
            });

            const fullName = fullUniversityName(uni.id, uni.name);
            const infoLabel = result ? `${fullName} ${result.duration_minutes}분` : fullName;
            const showInfo = () => {
                infoWindowRef.current.setContent(
                    `<div class="findu-keep" style="background:${INK_COLOR};color:white;font-size:13px;font-weight:500;padding:3px 8px;border-radius:4px;white-space:nowrap">${infoLabel}</div>`
                );
                infoWindowRef.current.open(mapRef.current, marker);
            };

            const mouseoverHandle = window.naver.maps.Event.addListener(marker, "mouseover", () => {
                if (!infoWindowRef.current || !mapRef.current) return;
                if (pinnedIdRef.current !== null) return;
                if (openInfoIdRef.current === uni.id) return;
                showInfo();
                openInfoIdRef.current = uni.id;
            });
            listenersRef.current.push(mouseoverHandle);

            const mouseoutHandle = window.naver.maps.Event.addListener(marker, "mouseout", () => {
                if (!infoWindowRef.current) return;
                if (pinnedIdRef.current === uni.id) return;
                if (openInfoIdRef.current !== uni.id) return;
                infoWindowRef.current.close();
                openInfoIdRef.current = null;
            });
            listenersRef.current.push(mouseoutHandle);

            const infoClickHandle = window.naver.maps.Event.addListener(marker, "click", () => {
                if (!infoWindowRef.current || !mapRef.current) return;
                if (pinnedIdRef.current === uni.id) {
                    infoWindowRef.current.close();
                    pinnedIdRef.current = null;
                    openInfoIdRef.current = null;
                } else {
                    showInfo();
                    pinnedIdRef.current = uni.id;
                    openInfoIdRef.current = uni.id;
                }
            });
            listenersRef.current.push(infoClickHandle);

            if (onSelectUniversity) {
                const selectHandle = window.naver.maps.Event.addListener(marker, "click", () => {
                    onSelectUniversity(uni.id);
                });
                listenersRef.current.push(selectHandle);
            }

            markersRef.current.push(marker);

            if (isSelected) {
                // 리스트에서 골랐을 때도 지도에서 어느 학교인지 바로 보이게 이름표를 고정해 띄운다.
                showInfo();
                pinnedIdRef.current = uni.id;
                openInfoIdRef.current = uni.id;
            }
        });
        requestAnimationFrame(() => mapElement.current && arrangeLabels(mapElement.current));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, homeLocation, homeLabel, universities, commuteResults, selectedUniversityId, onSelectUniversity, visibleCount, labelCount, savedAddresses, favoriteUniversityIds]);

    const moveCamera = (view: CameraView) => {
        stopCamera.current();
        stopCamera.current = flyTo(mapRef.current, view, mapElement.current!.getBoundingClientRect());
    };

    // 출발지와 목록에 보이는 대학이 한눈에 들어오는 위치
    const showOverview = () => {
        if (!homeLocation || !commuteResults) return;
        const uniById = new Map(universities.map((u) => [u.id, u]));
        const listed = commuteResults
            .filter((r) => r.duration_minutes <= maxMinutes)
            .sort((a, b) => a.duration_minutes - b.duration_minutes)
            .slice(0, labelCount)
            .flatMap((r) => uniById.get(r.university_id) ?? []);
        const padding = { top: 30, right: 50, bottom: sheetHeight() + 45, left: 50 };
        const size = mapElement.current!.getBoundingClientRect();
        moveCamera(viewOfPoints(mapRef.current, [homeLocation, ...listed], size, padding, 14));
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
            // 위쪽은 이름표가 들어갈 자리까지 비운다.
            const padding = { top: 40, right: 0, bottom: sheetHeight(), left: 0 };
            moveCamera(viewOfPoints(mapRef.current, [uni], size, padding, SCHOOL_ZOOM));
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
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-fill px-6 text-center">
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
            {!mapReady && <p className="absolute inset-0 flex items-center justify-center">지도 불러오는 중</p>}
            <div ref={mapElement} className="h-full w-full" />
            {imageBlocked && (
                <p role="status" className="absolute inset-x-4 top-4 z-10 rounded-lg border border-line bg-white px-4 py-3">
                    브라우저가 배경 지도를 막고 있어요.
                    <br />이 사이트만 추적 방지를 끄고 새로고침해 주세요.
                </p>
            )}
        </div>
    );
});

export default MapContainer;
