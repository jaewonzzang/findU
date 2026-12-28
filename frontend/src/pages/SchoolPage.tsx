import React from "react";
import { Link, useLocation } from "react-router-dom";
import { type Place, findSchoolPage, monthsLabel, nearbySchools } from "../utils/pages";

function rentSummary(places: Place[]): string {
    const known = places.filter((p) => p.rent);
    const rents = known.map((p) => p.rent!);
    const low = Math.min(...rents);
    if (low === Math.max(...rents)) return `가까운 역 근처 월세는 모두 ${low}만 원 정도예요.`;
    const cheapest = known.filter((p) => p.rent === low).map((p) => p.name);
    return `월세가 가장 낮은 곳은 ${cheapest.join(", ")} 근처로, ${low}만 원 정도예요.`;
}

const SchoolPage: React.FC = () => {
    const school = findSchoolPage(useLocation().pathname);
    if (!school) {
        return (
            <div className="mx-auto max-w-3xl px-5 py-8">
                <h1 className="mb-4 text-display font-semibold">findU에 없는 학교예요</h1>
                <Link to="/universities" className="text-accent underline">
                    대학 목록에서 고르기
                </Link>
            </div>
        );
    }
    const { id, name, places } = school;

    return (
        <div className="mx-auto max-w-3xl px-5 py-8">
            <h1 className="text-display font-semibold">{name} 근처 동네별 월세</h1>
            <p className="mt-3">{rentSummary(places)}</p>

            <table className="mt-6 w-full border-t border-line text-left">
                <thead>
                    <tr className="border-b border-line text-small">
                        <th className="px-0 py-2 font-medium">동네</th>
                        <th className="w-20 px-0 py-2 text-right font-medium">월세</th>
                        <th className="w-20 px-0 py-2 text-right font-medium">학교까지</th>
                    </tr>
                </thead>
                <tbody>
                    {places.map((p) => (
                        <tr key={p.name} className="border-b border-line align-top">
                            <td className="px-0 py-3">
                                <span className="font-medium">{p.name}</span>
                                <span className="block text-small text-sub">{p.dongs.join(", ")}</span>
                            </td>
                            <td className="px-0 py-3 text-right tabular-nums">{p.rent ? `${p.rent}만 원` : "계약 적음"}</td>
                            <td className="px-0 py-3 text-right font-medium tabular-nums">{p.minutes}분</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <Link
                to={`/?school=${id}`}
                className="mt-6 flex h-11 items-center justify-center rounded-lg bg-accent font-medium text-white md:inline-flex md:px-5"
            >
                지도에서 보기
            </Link>

            <h2 className="mt-10 text-title font-semibold">월세는 이렇게 구했어요</h2>
            <p className="mt-2 max-w-xl">
                {monthsLabel()} 국토교통부에 신고된 빌라, 다가구, 오피스텔 계약 가운데 40㎡, 보증금 2천만 원 이하인 월세의
                중간값이에요. 월세가 적힌 동네는 모두{" "}
                {Math.min(...places.flatMap((p) => p.deals ?? [])).toLocaleString()}건 이상을 봤어요. 방마다 값이 다르니 대략적인
                시세로 봐 주세요.
            </p>

            <h2 className="mt-10 text-title font-semibold">가까운 다른 학교</h2>
            <ul className="mt-1">
                {nearbySchools(id, 4).map((s) => (
                    <li key={s.id}>
                        <Link to={s.path} className="inline-flex h-11 items-center text-accent hover:underline">
                            {s.name}
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
};

export default SchoolPage;
