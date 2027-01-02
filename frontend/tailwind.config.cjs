/** @type {import('tailwindcss').Config} */
module.exports = {
    content: ["./index.html", "./src/**/*.{ts,tsx}"],
    theme: {
        // extend가 아니라 통째로 교체한다. 여기 없는 색과 크기(text-gray-400, text-xs 등)는 아예 못 쓴다.
        colors: {
            transparent: "transparent",
            current: "currentColor",
            white: "#FFFFFF",
            ink: "#17191C", // 제목, 본문, 출발지
            sub: "#565B63", // 보조 글씨. 이보다 연한 글씨는 없다 (흰 배경 대비 6.9:1)
            line: "#DFE2E6", // 구분선, 테두리
            fill: "#F3F4F5", // 눌림, 선택 배경
            accent: "#00804A", // 지금 고른 학교에만 쓴다
            error: "#B42318",
            kakao: "#FEE500", // 카카오 로그인 버튼에만
            naver: "#03C75A", // 네이버 로그인 버튼에만
        },
        fontSize: {
            small: ["13px", "1.5"],
            body: ["15px", "1.5"],
            title: ["17px", "1.4"],
            display: ["22px", "1.3"],
            large: ["26px", "1.32"], // 시트 제목
            place: ["28px", "1.25"], // 시트에 뜬 학교 이름
        },
        extend: {
            fontFamily: {
                sans: ['"Pretendard Variable"', "Pretendard", "-apple-system", '"Apple SD Gothic Neo"', '"Malgun Gothic"', "sans-serif"],
            },
        },
    },
    plugins: [],
};
