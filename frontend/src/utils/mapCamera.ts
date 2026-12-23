export interface CameraView {
    center: any;
    zoom: number;
}
interface Size {
    width: number;
    height: number;
}
interface Point {
    lat: number;
    lng: number;
}
interface Padding {
    top: number;
    right: number;
    bottom: number;
    left: number;
}

// 모든 지점이 여백 안쪽에 들어오는 지도 위치를 구한다.
// 네이버의 fitBounds는 아래 여백이 크면(모바일 결과 시트) 지점이 시트 뒤로 들어가서 직접 계산한다.
export function viewOfPoints(map: any, points: Point[], size: Size, padding: Padding, maxZoom: number): CameraView {
    const { LatLng, Point: OffsetPoint } = window.naver.maps;
    const projection = map.getProjection();
    const offsets = points.map((p) => projection.fromCoordToOffset(new LatLng(p.lat, p.lng)));
    const xs = offsets.map((o: any) => o.x);
    const ys = offsets.map((o: any) => o.y);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];

    const innerWidth = Math.max(1, size.width - padding.left - padding.right);
    const innerHeight = Math.max(1, size.height - padding.top - padding.bottom);
    // 확대 단계가 1 오르면 화면상 거리가 2배가 된다.
    const room = Math.min(innerWidth / Math.max(1, maxX - minX), innerHeight / Math.max(1, maxY - minY));
    const zoom = Math.max(6, Math.min(maxZoom, Math.floor(map.getZoom() + Math.log2(room))));
    const scale = 2 ** (zoom - map.getZoom());

    // 지점들의 한가운데가 여백 안쪽의 한가운데에 오도록 지도 중심을 그만큼 비껴 잡는다.
    const shiftX = (padding.right - padding.left) / 2 / scale;
    const shiftY = (padding.bottom - padding.top) / 2 / scale;
    const center = projection.fromOffsetToCoord(new OffsetPoint((minX + maxX) / 2 + shiftX, (minY + maxY) / 2 + shiftY));
    return { center, zoom };
}

const PAN_MS = 600; // 효과는 easeOutCubic만 쓴다. 네이버는 easeInOut 계열을 주면 아예 움직이지 않는다.
const ZOOM_MS = 350; // 네이버 확대 애니메이션이 끝나기를 기다리는 시간

// 지도를 부드럽게 옮긴다. 돌려받은 함수를 부르면 남은 단계를 멈춘다.
// 네이버 지도는 위치와 배율을 한꺼번에 바꾸면 순간이동하므로 이동과 확대를 나눠서 한다.
// 멀면 먼저 축소하고, 옮긴 뒤에 확대한다.
export function flyTo(map: any, view: CameraView, size: Size): () => void {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        map.setZoom(view.zoom, false);
        map.setCenter(view.center);
        return () => {};
    }

    const projection = map.getProjection();
    const from = projection.fromCoordToOffset(map.getCenter());
    const to = projection.fromCoordToOffset(view.center);
    const screens = Math.max(Math.abs(to.x - from.x) / size.width, Math.abs(to.y - from.y) / size.height);
    const zoomOut = Math.max(0, Math.ceil(Math.log2(screens)));
    const panZoom = Math.max(6, Math.min(map.getZoom() - zoomOut, view.zoom));

    const steps: [() => void, number][] = [];
    if (panZoom !== map.getZoom()) steps.push([() => map.setZoom(panZoom, true), ZOOM_MS]);
    if (screens > 0.005) {
        steps.push([() => map.morph(view.center, panZoom, { duration: PAN_MS, easing: "easeOutCubic" }), PAN_MS + 30]);
    }
    if (panZoom !== view.zoom) {
        steps.push([
            () => {
                map.setCenter(view.center); // 느린 기기에서 이동이 덜 끝났어도 끝 위치는 맞춘다
                map.setZoom(view.zoom, true);
            },
            0,
        ]);
    }

    let timer: ReturnType<typeof setTimeout>;
    const run = (i: number) => {
        if (i >= steps.length) return;
        const [start, wait] = steps[i];
        start();
        timer = setTimeout(() => run(i + 1), wait);
    };
    run(0);
    return () => clearTimeout(timer);
}
