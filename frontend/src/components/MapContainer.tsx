import { useEffect, useRef, useState } from "react";
import type { Coords, SavedAddress } from "../api";
import { isMapImageBlocked, loadNaverMaps } from "../utils/naverMaps";
import { type CameraView, flyTo, viewOfPoints } from "../utils/mapCamera";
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

export interface MapPin extends Coords {
    id: string;
    title: string;
    name?: string; // 있으면 "증산 48.3만"처럼 이름까지 적는다. 빈 글이면 값만 적는다
    value?: string; // 없으면 학사모를 넣는다
}

// 지도가 비출 곳. 새로 만들어 넘기면 그곳으로 움직인다.
export interface Frame {
    points: Coords[];
    maxZoom: number;
}

interface MapContainerProps {
    pins: MapPin[];
    labeled: string[]; // 글씨를 적을 핀. 겹치면 앞에 있는 것이 자리를 갖는다
    maxLabels: number; // 화면 안에 이보다 많이 적지 않는다
    dots: string[]; // 글씨를 못 적을 때 작은 점으로 남길 핀
    litId: string | null; // 크고 초록으로 보일 핀
    nameLit: boolean; // 고른 핀 아래에 이름을 적는다. 시트에 이름이 있으면 필요 없다
    area: [number, number, number, number] | null; // 옅게 칠할 구획
    home: Coords | null;
    school: Coords | null;
    savedAddresses: SavedAddress[];
    frame: Frame | null; // null이면 보던 곳에 머문다
    onSelect: (id: string) => void;
    onMapClick: () => void;
}

const CITY_HALL = { lat: 37.5665, lng: 126.978 };
export const SEOUL: Frame = { points: [CITY_HALL], maxZoom: 11 };

// 저장 주소를 그대로 검색하면 좌표가 사실상 같다 — 집 마커를 겹쳐 그리지 않고 별 하나로만 표시한다.
const SAME_POINT_EPSILON = 0.0002; // 약 22m
const SLIDE_WAIT = 120; // 슬라이더를 미는 동안에는 지도를 움직이지 않는다 (ms)

// 지도는 화면 전체에 깔려 있고 그 위에 시트나 카드가 떠 있다. 가려지지 않는 안쪽만 쓴다.
function visiblePadding() {
    if (!isMobile()) return { top: 50, right: 70, bottom: 60, left: 360 + 60, sheet: 0, cardRight: 360 };
    // 시트를 다 펼치면 지도가 거의 안 보이니, 반쯤 펼친 때와 같은 자리에 맞춘다.
    const sheet = Math.min(Number(document.getElementById("sheet")?.dataset.height ?? 0), window.innerHeight * 0.6);
    return { top: 100, right: 48, bottom: sheet + 44, left: 48, sheet, cardRight: 0 };
}

interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
}
const GAP = 6;
const overlaps = (a: Box, b: Box, gap = GAP) =>
    Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap;

interface Drawn {
    pin: MapPin;
    marker: any;
    width: number; // 글씨를 적었을 때의 너비
}

// 핀이 겹치면 읽을 수 없으니 앞에 있는 것부터 자리를 주고, 자리가 없으면 점으로 줄이거나 감춘다.
function arrangePins(map: any, root: HTMLElement, drawn: Map<string, Drawn>, props: MapContainerProps) {
    const { LatLng } = window.naver.maps;
    const projection = map.getProjection();
    const at = (p: Coords) => projection.fromCoordToOffset(new LatLng(p.lat, p.lng));
    // 화면 가장자리나 시트에 잘리는 글씨는 적지 않는다.
    const middle = projection.fromCoordToOffset(map.getCenter());
    const { clientWidth: width, clientHeight: height } = root;
    const cover = visiblePadding();
    const inView = ({ x, y, w, h }: Box) => {
        const left = x - middle.x + width / 2 - w / 2;
        const top = y - middle.y + height / 2 - h / 2;
        return left > cover.cardRight + 4 && left + w < width - 4 && top > 4 && top + h < height - cover.sheet - 28;
    };

    const taken: Box[] = [props.home, props.school].flatMap((p) => (p ? [{ ...at(p), w: 32, h: 32 }] : []));
    const dots = new Set(props.dots);
    const order = [...new Set([...(props.litId ? [props.litId] : []), ...props.labeled])];
    const states = new Map<string, { state: string; dx: number; dy: number; z: number }>();
    let written = 0;

    order.forEach((id, i) => {
        const found = drawn.get(id);
        if (!found) return;
        const lit = id === props.litId;
        const { x, y } = at(found.pin);
        const size = lit ? { w: found.width * 1.16, h: 34 } : { w: found.width, h: 28 };
        // 맨 앞 몇 곳은 목록에도 있으니, 가려지면 옆으로 비켜서라도 보여준다.
        const side = size.w / 2 + 14;
        const shifts = i < 5 && found.pin.name !== undefined ? [[0, 0], [0, -32], [0, 32], [-side, 0], [side, 0]] : [[0, 0]];
        const shift = shifts.find(([dx, dy]) => {
            const box = { x: x + dx, y: y + dy, ...size };
            return inView(box) && !taken.some((t) => overlaps(t, box, found.pin.name === "" ? 2 : GAP));
        });
        if (!lit && (!shift || written >= props.maxLabels)) return;
        const [dx, dy] = shift ?? [0, 0];
        taken.push({ x: x + dx, y: y + dy, ...size });
        written++;
        states.set(id, { state: lit ? "lit" : "label", dx, dy, z: lit ? 999 : 600 - Math.min(i, 300) });
    });

    // 글씨 밑에 반쯤 깔린 점은 지저분하다.
    const covered = (id: string) => {
        const point = { ...at(drawn.get(id)!.pin), w: 10, h: 10 };
        return taken.some((t) => overlaps(t, point, 0));
    };
    drawn.forEach(({ marker }, id) => {
        const el = root.querySelector<HTMLElement>(`[data-pin="${id}"]`);
        if (!el) return;
        const { state, dx, dy, z } = states.get(id) ?? { state: dots.has(id) && !covered(id) ? "dot" : "hidden", dx: 0, dy: 0, z: 100 };
        el.dataset.state = state;
        el.style.setProperty("--dx", `${dx}px`);
        el.style.setProperty("--dy", `${dy}px`);
        marker.setZIndex(z);
    });
}

const CAP =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 4 1.5 9.2 12 14.4l8-4V16h2V9.2z"/><path d="M5.5 13v3.6c0 1.5 2.9 2.9 6.5 2.9s6.5-1.4 6.5-2.9V13L12 16.3z"/></svg>';

const MapContainer = (props: MapContainerProps) => {
    const { pins, labeled, maxLabels, dots, litId, nameLit, area, home, school, savedAddresses, frame } = props;
    const mapElement = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<any>(null);
    const drawnRef = useRef(new Map<string, Drawn>());
    const drawnKey = useRef("");
    const infoWindowRef = useRef<any>(null);
    const stopCamera = useRef<() => void>(() => {});
    const placedRef = useRef(false);
    const [mapReady, setMapReady] = useState(false);
    const [imageBlocked, setImageBlocked] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    // 지도에 건 이벤트는 다시 걸지 않으므로 최신 값을 ref로 꺼내 쓴다.
    const latest = useRef(props);
    latest.current = props;

    const arrange = () => {
        if (mapElement.current && mapRef.current && mapsAvailable()) {
            arrangePins(mapRef.current, mapElement.current, drawnRef.current, latest.current);
        }
    };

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
                    zoom: SEOUL.maxZoom,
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
                    pixelOffset: new window.naver.maps.Point(0, -20),
                });
                // 확대·이동이 끝날 때마다 글씨를 적을 핀을 다시 고른다.
                window.naver.maps.Event.addListener(map, "idle", arrange);
                mapClickHandle = window.naver.maps.Event.addListener(map, "click", () => latest.current.onMapClick());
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
            if (mapClickHandle && mapsAvailable()) window.naver.maps.Event.removeListener(mapClickHandle);
            if (infoWindowRef.current && mapsAvailable()) infoWindowRef.current.close();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 집, 학교, 저장한 주소
    useEffect(() => {
        if (!mapReady || !mapsAvailable()) return;
        const { Marker, LatLng, Point } = window.naver.maps;
        const markers: any[] = [];
        const add = (p: Coords, content: string, anchor: [number, number], zIndex: number, title?: string) =>
            markers.push(
                new Marker({
                    position: new LatLng(p.lat, p.lng),
                    map: mapRef.current,
                    title,
                    icon: { content, anchor: new Point(...anchor) },
                    zIndex,
                })
            );

        const isSaved = (p: Coords) =>
            savedAddresses.some(
                (s) =>
                    s.lat !== null &&
                    s.lng !== null &&
                    Math.abs(s.lat - p.lat) < SAME_POINT_EPSILON &&
                    Math.abs(s.lng - p.lng) < SAME_POINT_EPSILON
            );
        if (home && !isSaved(home)) add(home, '<div class="pin-home"></div>', [9, 9], 1000);
        if (school) add(school, `<div class="pin-school">${CAP}</div>`, [16, 16], 700);
        savedAddresses.forEach(({ lat, lng, address }) => {
            if (lat === null || lng === null) return;
            const star = `<div style="position:relative;width:20px;height:25px"><div style="display:flex;align-items:center;justify-content:center;width:20px;height:20px;background:#17191C;border:2px solid white;border-radius:9999px;box-shadow:0 1px 3px rgba(0,0,0,0.3);color:white;font-size:10px;line-height:1">★</div><div style="position:absolute;top:19px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-top:6px solid white"></div></div>`;
            add({ lat, lng }, star, [10, 25], 900, address);
        });
        return () => markers.forEach((m) => m.setMap(null));
    }, [mapReady, home, school, savedAddresses]);

    useEffect(() => {
        if (!mapReady || !mapsAvailable()) return;
        const { Marker, LatLng, Point, Event } = window.naver.maps;
        const root = mapElement.current!;
        const drawn = drawnRef.current;
        const listeners: any[] = [];
        const hoverable = window.matchMedia("(hover: hover)").matches;
        // 내용이 달라졌을 때만 하나씩 나타난다. 관심 대학을 누를 때마다 움직이면 어지럽다.
        const key = pins.map((p) => `${p.id}${p.value ?? ""}`).join();
        const motion = key === drawnKey.current ? "" : "pin-in";
        drawnKey.current = key;
        const order = new Map(latest.current.labeled.map((id, i) => [id, i]));

        pins.forEach((pin) => {
            const text = pin.name !== undefined ? `<i ${pin.name ? "" : "hidden"}>${pin.name}</i><b>${pin.value}</b>` : `<b>${pin.value ?? CAP}</b>`;
            const delay = Math.min(order.get(pin.id) ?? 0, 12) * 40;
            const marker = new Marker({
                position: new LatLng(pin.lat, pin.lng),
                map: mapRef.current,
                title: pin.title,
                icon: {
                    content: `<div class="pin ${pin.name === "" ? "pin-block" : ""} ${motion}" data-pin="${pin.id}"><span style="animation-delay:${delay}ms">${text}</span>${
                        pin.name !== undefined ? "" : `<div class="pin-name">${pin.title}</div>`
                    }</div>`,
                    anchor: new Point(0, 0),
                },
                zIndex: 100,
            });
            listeners.push(Event.addListener(marker, "click", () => latest.current.onSelect(pin.id)));
            // 마우스를 올리면 이름을 보여준다. 손가락으로 누를 때는 필요 없다.
            if (hoverable && pin.name === undefined) {
                const label = pin.title + (pin.value ? ` ${pin.value}분` : "");
                listeners.push(
                    Event.addListener(marker, "mouseover", () => {
                        if (latest.current.litId === pin.id) return;
                        infoWindowRef.current?.setContent(`<div class="pin-name" style="display:block;position:static;transform:none">${label}</div>`);
                        infoWindowRef.current?.open(mapRef.current, marker);
                    }),
                    Event.addListener(marker, "mouseout", () => infoWindowRef.current?.close())
                );
            }
            drawn.set(pin.id, { pin, marker, width: 0 });
        });
        drawn.forEach((d, id) => {
            d.width = root.querySelector<HTMLElement>(`[data-pin="${id}"] > span`)?.offsetWidth || 90;
        });
        return () => {
            listeners.forEach((l) => Event.removeListener(l));
            drawn.forEach(({ marker }) => marker.setMap(null));
            drawn.clear();
            infoWindowRef.current?.close();
        };
    }, [mapReady, pins]);

    useEffect(() => {
        if (!mapReady || !area || !mapsAvailable()) return;
        const { Rectangle, LatLng, LatLngBounds } = window.naver.maps;
        const [south, west, north, east] = area;
        const shade = new Rectangle({
            map: mapRef.current,
            bounds: new LatLngBounds(new LatLng(south, west), new LatLng(north, east)),
            fillColor: "#00804A",
            fillOpacity: 0.16,
            strokeWeight: 0,
            clickable: false,
        });
        return () => shade.setMap(null);
    }, [mapReady, area]);

    useEffect(() => {
        if (!mapReady) return;
        infoWindowRef.current?.close();
        arrange();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, pins, labeled, maxLabels, dots, litId, home, school]);

    useEffect(() => {
        if (!mapReady || !frame || !mapsAvailable()) return;
        const move = () => {
            const map = mapRef.current;
            const size = mapElement.current!.getBoundingClientRect();
            const view: CameraView = viewOfPoints(map, frame.points, size, visiblePadding(), frame.maxZoom);
            stopCamera.current();
            if (placedRef.current) {
                stopCamera.current = flyTo(map, view, size);
                return;
            }
            // 처음 열 때는 움직이지 않고 제자리에서 시작한다.
            placedRef.current = true;
            map.setZoom(view.zoom, false);
            map.setCenter(view.center);
            arrange();
        };
        if (!placedRef.current) return move();
        const timer = setTimeout(move, SLIDE_WAIT);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, frame]);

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
                <p>지도를 불러오지 못했습니다. ({loadError})</p>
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
            <div
                ref={mapElement}
                data-name-lit={nameLit || undefined}
                className={`isolate h-full w-full transition-opacity duration-500 ${mapReady ? "" : "opacity-0"}`}
            />
            {imageBlocked && (
                <p role="status" className="enter absolute inset-x-4 top-[84px] z-10 rounded-2xl bg-white px-4 py-3 shadow-lg md:left-[376px] md:right-auto md:top-4">
                    브라우저 추적 방지 때문에 지도가 차단됐습니다.
                    <br />이 사이트에서만 끄고 새로고침해 주세요.
                </p>
            )}
        </div>
    );
};

export default MapContainer;
