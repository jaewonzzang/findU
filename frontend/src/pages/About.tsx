import React from "react";

const About: React.FC = () => {
    return (
        <div className="mx-auto max-w-3xl px-5 py-8">
            <h1 className="mb-4 text-display font-semibold">findU 소개</h1>
            <div className="max-w-xl space-y-4">
                <p>집에서 대학까지의 통학 시간을 한 번에 비교하는 서비스예요.</p>
                <p>
                    길찾기 앱은 한 번에 한 학교만 볼 수 있어요. findU는 출발지를 한 번만 넣으면
                    서울·수도권 대학을 통학 시간이 짧은 순으로 보여줘요.
                </p>
                <h2 className="pt-4 text-title font-semibold">시간은 이렇게 계산해요</h2>
                <p>
                    역과 역 사이 소요 시간과 환승 시간을 더하고, 역까지 가는 시간은 거리로 어림해요. 급행은 9호선만 넣었고 버스
                    시간표는 없어서 실제와 10분 넘게 다를 수 있어요.
                </p>
                <h2 className="pt-4 text-title font-semibold">월세는 이렇게 구해요</h2>
                <p>
                    국토교통부에 신고된 최근 석 달 빌라, 다가구, 오피스텔 계약 가운데 40㎡, 보증금 2천만 원 이하인 월세를 봐요. 비싼 쪽과 싼 쪽을 4분의 1씩
                    빼고 평균을 내요. 계약이 적은 동네는 비워 둬요.
                </p>
                <h2 className="pt-4 text-title font-semibold">자료 출처</h2>
                <p>
                    지하철 자료는 서울교통공사와 행정안전부가 공공누리 제1유형으로 개방한 시간표와 역 정보를{" "}
                    <a
                        href="https://github.com/minseok852/subway-etl"
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent underline"
                    >
                        subway-etl
                    </a>
                    이 정리한 것을 써요.
                </p>
            </div>
        </div>
    );
};

export default About;
