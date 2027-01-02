import React from "react";
import { Link } from "react-router-dom";
import { formatRent, monthsLabel, rankSchools, regionAverage, rentRange } from "../utils/pages";

const Region: React.FC<{ title: string; inSeoul: boolean }> = ({ title, inSeoul }) => {
    const schools = rankSchools(inSeoul);
    return (
        <>
            <h2 className="mt-10 text-title font-semibold">{title}</h2>
            <table className="mt-3 w-full border-t border-line text-left">
                <thead>
                    <tr className="border-b border-line text-small">
                        <th className="w-9 px-0 py-2 font-medium">순위</th>
                        <th className="px-0 py-2 font-medium">대학</th>
                        <th className="px-0 py-2 text-right font-medium">동네별</th>
                        <th className="w-[88px] px-0 py-2 text-right font-medium">평균</th>
                    </tr>
                </thead>
                <tbody>
                    {schools.map((s) => (
                        <tr key={s.id} className="border-b border-line">
                            <td className="px-0 tabular-nums">{schools.filter((o) => o.average > s.average).length + 1}</td>
                            <td className="px-0">
                                <Link to={s.path} className="inline-flex h-11 items-center font-medium hover:underline">
                                    {s.short}
                                </Link>
                            </td>
                            <td className="px-0 whitespace-nowrap text-right text-small tabular-nums text-sub">{rentRange(s)}</td>
                            <td className="px-0 text-right font-medium tabular-nums">{formatRent(s.average)}만 원</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </>
    );
};

const Rents: React.FC = () => {
    const [first, second] = rankSchools(true);
    const cheapest = rankSchools(true).slice(-1)[0];
    return (
        <div className="mx-auto max-w-3xl px-5 py-8">
            <h1 className="text-display font-semibold">서울 대학가 월세 순위</h1>
            <p className="mt-3 max-w-xl">
                서울 대학가 자취방 평균 월세는 {formatRent(regionAverage(true))}만 원입니다. {first.short} 근처가 {formatRent(first.average)}만 원으로 가장
                비싸고, {second.short} 근처가 {formatRent(second.average)}만 원으로 두 번째입니다. 가장 저렴한 곳은 {cheapest.short} 근처로{" "}
                {formatRent(cheapest.average)}만 원입니다.
            </p>
            <Region title="서울" inSeoul />
            <Region title="경기·인천" inSeoul={false} />

            <h2 className="mt-10 text-title font-semibold">순위 산정 기준</h2>
            <p className="mt-2 max-w-xl">
                학교에서 가까운 역 5곳 근처 월세의 평균입니다. {monthsLabel()} 국토교통부에 신고된 전용면적 40㎡, 보증금 2천만 원
                이하 빌라·오피스텔 월세 계약이 기준이며, 거래가 적은 동네는 제외했습니다. 매달 갱신됩니다.
            </p>
        </div>
    );
};

export default Rents;
