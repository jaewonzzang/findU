let loadPromise: Promise<void> | null = null;
const TIMEOUT_MS = 15000;

export function loadNaverMaps(): Promise<void> {
    if (typeof window === "undefined") {
        return Promise.reject(new Error("Naver Maps requires a browser"));
    }
    if ((window as any).naver?.maps) return Promise.resolve();
    if (loadPromise) return loadPromise;

    loadPromise = new Promise<void>((resolve, reject) => {
        const clientId = import.meta.env.VITE_NAVER_MAP_CLIENT_ID;
        if (!clientId) {
            reject(new Error("VITE_NAVER_MAP_CLIENT_ID is not set"));
            return;
        }
        const fail = (reason: string) => {
            loadPromise = null;
            reject(new Error(reason));
        };

        // 인증 실패는 스크립트 로드가 끝난 뒤에 이 전역 콜백으로 따로 통보된다.
        (window as any).navermap_authFailure = () =>
            fail("Naver Maps 인증 실패 (클라이언트 ID 또는 등록된 도메인 확인 필요)");

        // 응답이 없으면 onerror도 오지 않아 빈 화면으로 남는다.
        const timer = setTimeout(() => fail("응답 없음"), TIMEOUT_MS);

        const script = document.createElement("script");
        script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${clientId}`;
        script.async = true;
        script.onload = () => {
            clearTimeout(timer);
            // 인증이 거부되면 스크립트는 정상 로드되지만 naver.maps 가 비어 있다.
            // 이때 resolve 하면 호출부가 null 을 참조해 앱 전체가 죽으므로 여기서 걸러낸다.
            if ((window as any).naver?.maps) resolve();
            else fail("Naver Maps를 초기화하지 못했습니다");
        };
        script.onerror = () => {
            clearTimeout(timer);
            fail("지도 파일을 받지 못함");
        };
        document.head.appendChild(script);
    });

    return loadPromise;
}

// 네이버 지도의 배경 그림은 pstatic.net에서 온다. 이 주소가 광고 차단 목록(Disconnect)에 있어서
// 파이어폭스 같은 브라우저는 지도 틀과 점만 남기고 배경을 막는다. 작은 그림 하나를 받아 보고 알아낸다.
export function isMapImageBlocked(): Promise<boolean> {
    return new Promise((resolve) => {
        const image = new Image();
        image.onload = () => resolve(false);
        image.onerror = () => resolve(true);
        image.src = "https://ssl.pstatic.net/static/maps/mantle/1x/new-naver-logo-normal.png";
    });
}
