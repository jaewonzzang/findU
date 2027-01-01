import React from "react";
import { type NearbyPlace, compareToWalking, isWalk, timeLabel } from "../utils/nearby";
import { dealMonths, formatRent } from "../utils/pages";
import RoundButton from "./RoundButton";

interface PlaceDetailProps {
    place: NearbyPlace;
    all: NearbyPlace[];
    schoolName: string;
    onClose: () => void;
}

const PlaceDetail: React.FC<PlaceDetailProps> = ({ place, all, schoolName, onClose }) => {
    const comparison = compareToWalking(place, all);
    const facts = [
        [`${schoolName}까지`, timeLabel(place)],
        ...(isWalk(place) ? [] : [["가는 길", place.route]]),
        ["실제 계약", `${dealMonths()} ${place.deals.toLocaleString()}건`],
    ];

    return (
        <section aria-label="고른 동네" className="enter px-5 pb-4 md:px-6 md:pb-5 md:pt-2">
            <div className="-mr-1.5 flex items-start justify-between">
                <h1 className="text-large font-bold tracking-[-0.02em]">
                    {place.name}
                    <br />월 {formatRent(place.rent)}만 원
                </h1>
                <RoundButton icon="close" label="닫기" onClick={onClose} />
            </div>
            {comparison && <p className="mt-2 text-title">{comparison}</p>}
            <dl className="mt-3 text-title tabular-nums md:text-[16px]">
                {facts.map(([term, value]) => (
                    <div key={term} className="flex min-h-[56px] items-center justify-between gap-5 border-b border-line py-3 last:border-0">
                        <dt className="shrink-0">{term}</dt>
                        <dd className="text-right font-semibold">{value}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
};

export default PlaceDetail;
