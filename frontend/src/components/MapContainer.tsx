import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { SavedAddress } from "../api";
import { CommuteResult, University } from "../types/university";
import { loadNaverMaps } from "../utils/naverMaps";
import { shortUniversityName } from "../utils/universityName";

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
    universities: University[];
    commuteResults: CommuteResult[] | null;
    visibleUniversityIds: Set<string> | null;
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
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="white" aria-hidden><path d="M12 3 1 8.5l11 5.5 9-4.5V16h2V8.5L12 3zM5 13.2V17c0 1.7 3.1 3 7 3s7-1.3 7-3v-3.8l-7 3.5-7-3.5z"/></svg>';

const MapContainer = forwardRef<MapContainerHandle, MapContainerProps>(({
    homeLocation,
    universities,
    commuteResults,
    visibleUniversityIds,
    selectedUniversityId,
    onSelectUniversity,
    onMapClick,
    maxMinutes,
    labelCount,
    savedAddresses,
    favoriteUniversityIds,
}, ref) => {
    const mapElement = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<any>(null);
    const markersRef = useRef<any[]>([]);
    const infoWindowRef = useRef<any>(null);
    const openInfoIdRef = useRef<string | null>(null);
    const pinnedIdRef = useRef<string | null>(null);
    const listenersRef = useRef<any[]>([]);
    const [mapReady, setMapReady] = useState(false);
    // 지도 init effect는 한 번만 돌기 때문에 최신 콜백을 ref로 넘겨준다.
    const onMapClickRef = useRef(onMapClick);
    onMapClickRef.current = onMapClick;
    const [loadError, setLoadError] = useState<string | null>(null);

    useImperativeHandle(ref, () => ({
        resetView: () => {
            if (mapRef.current && mapsAvailable()) {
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
            const homeMarker = new window.naver.maps.Marker({
                position: new window.naver.maps.LatLng(homeLocation.lat, homeLocation.lng),
                map,
                icon: {
                    content:
                        '<div class="findu-keep" style="box-sizing:border-box;background:' + INK_COLOR + ';width:20px;height:20px;border-radius:9999px;border:3px solid white;box-shadow:0 0 0 1px ' + INK_COLOR + '"></div>',
                    anchor: new window.naver.maps.Point(10, 10),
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
                    content: `<div style="position:relative;width:26px;height:32px"><div style="display:flex;align-items:center;justify-content:center;width:26px;height:26px;background:${INK_COLOR};border:3px solid white;border-radius:9999px;box-shadow:0 2px 6px rgba(0,0,0,0.3);color:white;font-size:12px;line-height:1">★</div><div style="position:absolute;top:25px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid white"></div></div>`,
                    anchor: new window.naver.maps.Point(13, 32),
                },
                zIndex: 900,
            });
            markersRef.current.push(savedMarker);
        });

        universities.forEach((uni) => {
            if (visibleUniversityIds && !visibleUniversityIds.has(uni.id)) return;

            const result = resultById.get(uni.id);
            const isFavorite = favoriteUniversityIds?.has(uni.id) ?? false;
            // 관심 대학은 시간 필터에 걸려도 계속 보여준다 — 표시가 목적이라 사라지면 의미가 없다.
            if (result && result.duration_minutes > maxMinutes && !isFavorite) return;

            const isSelected = uni.id === selectedUniversityId;

            const rank = rankById.get(uni.id);
            const isListed = rank !== undefined && rank <= labelCount;

            const color = result ? ACCENT_COLOR : NEUTRAL_COLOR;
            const size = isSelected ? 24 : isListed ? 16 : 10;
            const border = isSelected ? 7 : isListed ? 4 : 3;

            // 관심 대학은 점 대신 학사모 마커로 바꾼다. 나머지는 결과 목록의 선 끝과 같은
            // 노선도 역 모양(흰 원 + 굵은 테두리)이다.
            const dot = isFavorite
                ? `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;background:${color};border:3px solid white;border-radius:9999px;box-shadow:0 2px 8px rgba(0,0,0,0.3);cursor:pointer">${GRADUATION_CAP}</div>`
                : `<div class="findu-keep" style="box-sizing:border-box;background:white;width:${size}px;height:${size}px;border-radius:9999px;border:${border}px solid ${color};box-shadow:0 0 0 1.5px white;cursor:pointer"></div>`;

            const iconSize = isFavorite ? 30 : size;
            const labelTop = isFavorite ? 34 : size + 4;
            const positionedLabel = result && isListed && !isSelected
                ? `<div class="findu-label" data-rank="${rank ?? 99}" style="visibility:hidden;position:absolute;top:${labelTop}px;left:50%;transform:translateX(-50%);background:white;padding:1px 6px;border-radius:4px;font-size:14px;font-weight:600;color:${INK_COLOR};box-shadow:0 0 0 1px #DFE2E6;white-space:nowrap">${shortUniversityName(uni.id, uni.name)} ${result.duration_minutes}분</div>`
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

            const infoLabel = result ? `${uni.name} ${result.duration_minutes}분` : uni.name;
            const showInfo = () => {
                infoWindowRef.current.setContent(
                    `<div class="findu-keep" style="background:${INK_COLOR};color:white;font-size:15px;font-weight:600;padding:5px 10px;border-radius:6px;white-space:nowrap">${infoLabel}</div>`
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
                const { LatLng, LatLngBounds } = window.naver.maps;
                const target = new LatLng(uni.lat, uni.lng);
                const projection = map.getProjection();
                const point = projection.fromCoordToOffset(target);
                const home = homeLocation && new LatLng(homeLocation.lat, homeLocation.lng);
                const homePoint = home && projection.fromCoordToOffset(home);
                const box = mapElement.current!.getBoundingClientRect();
                const visibleHeight = box.height - sheetHeight();
                // 학교를 가운데 두면 출발지가 화면 밖으로 나가는 경우엔 둘 다 보이게 맞춘다.
                const homeWouldHide =
                    homePoint &&
                    (Math.abs(homePoint.x - point.x) > box.width / 2 - 20 ||
                        Math.abs(homePoint.y - point.y) > visibleHeight / 2 - 20);
                if (home && homeWouldHide) {
                    const bounds = new LatLngBounds(home, home);
                    bounds.extend(target);
                    // 위쪽은 이름표가 들어갈 자리까지 비운다.
                    map.fitBounds(bounds, { top: 80, right: 80, bottom: sheetHeight() + 40, left: 80, maxZoom: 14 });
                } else {
                    // 모바일은 시트 위쪽에 남은 지도의 한가운데로 옮긴다.
                    point.y += sheetHeight() / 2;
                    map.panTo(projection.fromOffsetToCoord(point));
                }
            }
        });
        requestAnimationFrame(() => mapElement.current && arrangeLabels(mapElement.current));
    }, [mapReady, homeLocation, universities, commuteResults, visibleUniversityIds, selectedUniversityId, onSelectUniversity, maxMinutes, labelCount, savedAddresses, favoriteUniversityIds]);

    // 새 결과가 나오면 출발지와 목록에 보이는 대학이 한눈에 들어오게 맞춘다.
    // 슬라이더를 움직일 때마다 지도가 튀면 어지러우니 maxMinutes는 의존성에서 뺀다.
    useEffect(() => {
        if (!mapReady || !mapRef.current || !mapsAvailable() || !homeLocation || !commuteResults) return;
        const { LatLng, LatLngBounds } = window.naver.maps;
        const home = new LatLng(homeLocation.lat, homeLocation.lng);
        const bounds = new LatLngBounds(home, home);
        const uniById = new Map(universities.map((u) => [u.id, u]));
        commuteResults
            .filter((r) => r.duration_minutes <= maxMinutes)
            .sort((a, b) => a.duration_minutes - b.duration_minutes)
            .slice(0, labelCount)
            .forEach((r) => {
                const uni = uniById.get(r.university_id);
                if (uni) bounds.extend(new LatLng(uni.lat, uni.lng));
            });
        mapRef.current.fitBounds(bounds, {
            top: 40,
            right: 60,
            bottom: sheetHeight() + 60,
            left: 60,
            maxZoom: 14,
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, homeLocation, commuteResults, universities, labelCount]);

    if (loadError) {
        return (
            <div className="flex h-full w-full items-center justify-center bg-fill px-6 text-center text-small text-sub">
                지도를 불러오지 못했습니다. ({loadError})
            </div>
        );
    }

    return <div ref={mapElement} className="w-full h-full" />;
});

export default MapContainer;
