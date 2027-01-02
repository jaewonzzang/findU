import React from "react";

const About: React.FC = () => {
    return (
        <div className="mx-auto max-w-3xl px-5 py-8">
            <h1 className="mb-4 text-display font-semibold">findU 소개</h1>
            <div className="max-w-xl space-y-4">
                <p>
                    서울·수도권 38개 대학 근처의 자취방 월세를 비교하는 서비스입니다. 학교까지 걸어갈 수 있는 동네부터 대중교통으로
                    40분 걸리는 동네까지 월세가 낮은 순으로 볼 수 있습니다.
                </p>
                <h2 className="pt-4 text-title font-semibold">월세 산정 기준</h2>
                <p>
                    최근 1년간 계약된 전용면적 40㎡, 보증금 2천만 원 이하 빌라·오피스텔 월세 계약의 평균입니다. 상위와
                    하위 25%, 공공임대로 추정되는 건물, 거래가 적은 동네는 제외했습니다.
                </p>
                <p>
                    도보권은 가로세로 350m 구역별로, 그 밖은 역 주변 동네별로 계산합니다. 다가구는 번지가 공개되지 않아 동 평균으로
                    따로 표시합니다. 평단가는 월세를 전용면적 평수로 나눈 값입니다.
                </p>
                <h2 className="pt-4 text-title font-semibold">통학 시간 산정 기준</h2>
                <p>
                    지하철역 사이의 소요 시간과 환승 시간에 역까지 가는 시간을 더한 값입니다. 역까지 가는 시간은 거리로 추정합니다.
                    버스 시간표와 9호선 외 급행은 반영하지 않아 실제와 10분 이상 차이 날 수 있습니다.
                </p>
                <h2 className="pt-4 text-title font-semibold">자료 출처</h2>
                <p>
                    월세는 국토교통부 실거래가 자료입니다. 지하철은 서울교통공사와 행정안전부가 공공누리 제1유형으로 개방한 시간표와 역 정보를{" "}
                    <a
                        href="https://github.com/minseok852/subway-etl"
                        target="_blank"
                        rel="noreferrer"
                        className="underline"
                    >
                        subway-etl
                    </a>
                    에서 가져왔습니다. 계약한 집의 위치는 소상공인시장진흥공단 상가(상권)정보의 번지 좌표로 추정했으며,
                    캠퍼스 경계는 © OpenStreetMap 기여자의 자료입니다.
                </p>
            </div>
        </div>
    );
};

export default About;
