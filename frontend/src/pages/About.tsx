import React from "react";

const About: React.FC = () => {
    return (
        <div className="mx-auto max-w-3xl px-5 py-8">
            <h1 className="mb-4 text-display font-bold">findU 소개</h1>
            <div className="max-w-xl space-y-4">
                <p>집에서 대학까지의 통학 시간을 한 번에 비교하는 서비스예요.</p>
                <p>
                    길찾기 앱은 한 번에 한 학교만 볼 수 있어요. findU는 출발지를 한 번만 넣으면
                    서울·수도권 대학을 통학 시간이 짧은 순으로 보여줘요.
                </p>
            </div>
        </div>
    );
};

export default About;
