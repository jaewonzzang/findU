import React from "react";
import { METRICS, type Metric, type NearbyPlace, compareToWalking, isWalk, priceOf, timeLabel } from "../utils/nearby";
import { dealMonths, formatRent } from "../utils/pages";
import RoundButton from "./RoundButton";

interface PlaceDetailProps {
    place: NearbyPlace;
    all: NearbyPlace[];
    metric: Metric;
    schoolName: string;
    onClose: () => void;
}

const PlaceDetail: React.FC<PlaceDetailProps> = ({ place, all, metric, schoolName, onClose }) => {
    const comparison = metric === "rent" || isWalk(place) ? compareToWalking(place, all) : null;
    const rents: [string, number | null][] = [
        ["빌라", place.villa],
        ["오피스텔", place.officetel],
        // 구획에서는 다가구만 동 전체 평균이라 밝혀 둔다
        [isWalk(place) ? "다가구 (동 평균)" : "다가구", place.multi],
    ];
    const facts = [
        [`${schoolName}까지`, timeLabel(place)],
        ...(isWalk(place) ? [] : [["가는 길", place.route]]),
        ...rents.flatMap(([kind, rent]) => (rent === null ? [] : [[kind, `월 ${formatRent(rent)}만 원`]])),
        ["실제 계약", `${dealMonths()} ${place.deals.toLocaleString()}건`],
    ];

    return (
        <section aria-label="고른 동네" className="enter px-5 pb-4 md:px-6 md:pb-5 md:pt-2">
            <div className="-mr-1.5 flex items-start justify-between">
                <h1 className="text-large font-bold tracking-[-0.02em]">
                    {place.name}
                    <br />
                    {METRICS[metric].prefix} {formatRent(priceOf(place, metric))}만 원
                </h1>
                <RoundButton icon="close" label="닫기" onClick={onClose} />
            </div>
            {comparison && <p className="mt-2 text-title">{comparison}</p>}
            <dl className="mt-3 text-title tabular-nums md:text-[16px]">
                {facts.map(([term, value]) => (
                    <div key={term} className="flex min-h-[48px] items-center justify-between gap-5 border-b border-line py-2.5 last:border-0">
                        <dt className="shrink-0">{term}</dt>
                        <dd className="text-right font-semibold">{value}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
};

export default PlaceDetail;
