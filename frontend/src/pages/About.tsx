import React from "react";

const About: React.FC = () => {
    return (
        <div className="mx-auto max-w-3xl px-5 py-8">
            <h1 className="mb-4 text-display font-semibold">findU 소개</h1>
            <div className="max-w-xl space-y-4">
                <p>대학 근처 동네의 월세를 실제 계약으로 비교하는 서비스예요.</p>
                <p>
                    학교를 고르면 걸어 다닐 동네부터 대중교통으로 40분 걸리는 동네까지 월세를 싼 순으로 보여줘요. 조금 멀어지면
                    얼마나 싸지는지 바로 알 수 있어요.
                </p>
                <h2 className="pt-4 text-title font-semibold">월세는 이렇게 구해요</h2>
                <p>
                    국토교통부에 신고된 지난 1년 빌라와 오피스텔 계약 가운데 40㎡, 보증금 2천만 원 이하인 월세를 봐요. 비싼 쪽과
                    싼 쪽을 4분의 1씩 빼고 평균을 내요. LH 같은 공공임대로 보이는 건물과 계약이 적은 동네는 빼요.
                </p>
                <p>
                    걸어 다닐 거리는 350m 네모로 나눠 구획마다 월세를 내고, 그보다 멀면 역 근처 동네로 봐요. 다가구는 계약에
                    번지가 없어 구획을 알 수 없어서 동네 평균만 따로 적어요.
                </p>
                <p>
                    평단가는 월세를 전용면적 평수로 나눈 값이에요.
                </p>
                <h2 className="pt-4 text-title font-semibold">시간은 이렇게 계산해요</h2>
                <p>
                    역과 역 사이 소요 시간과 환승 시간을 더하고, 역까지 가는 시간은 거리로 어림해요. 급행은 9호선만 넣었고 버스
                    시간표는 없어서 실제와 10분 넘게 다를 수 있어요.
                </p>
                <h2 className="pt-4 text-title font-semibold">자료 출처</h2>
                <p>
                    지하철 자료는 서울교통공사와 행정안전부가 공공누리 제1유형으로 개방한 시간표와 역 정보를{" "}
                    <a
                        href="https://github.com/minseok852/subway-etl"
                        target="_blank"
                        rel="noreferrer"
                        className="underline"
                    >
                        subway-etl
                    </a>
                    이 정리한 것을 써요. 계약한 집의 위치는 소상공인시장진흥공단 상가(상권)정보의 번지 좌표로 어림하고, 캠퍼스
                    경계는 © OpenStreetMap 기여자의 자료예요.
                </p>
            </div>
        </div>
    );
};

export default About;
