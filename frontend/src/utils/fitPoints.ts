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

// 모든 지점이 여백 안쪽에 들어오게 지도를 옮긴다.
// 네이버의 fitBounds는 아래 여백이 크면(모바일 결과 시트) 지점이 시트 뒤로 들어가서 직접 계산한다.
export function fitPoints(map: any, points: Point[], size: { width: number; height: number }, padding: Padding, maxZoom: number) {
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
    map.morph(center, zoom);
}
