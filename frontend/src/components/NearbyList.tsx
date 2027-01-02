import React from "react";
import { METRICS, type Metric, type Step, priceOf, stepTitle, timeLabel } from "../utils/nearby";
import { formatRent } from "../utils/pages";

interface NearbyListProps {
    steps: Step[]; // 불러오는 중에는 비어 있다
    index: number;
    onIndexChange: (index: number) => void;
    metric: Metric;
    onMetricChange: ((metric: Metric) => void) | null; // 평단가를 낼 수 없는 학교는 null
    onSelect: (id: string) => void;
}

const stepName = ({ minutes }: Step) => (minutes === 0 ? "걸어서" : `${minutes}분`);

// 줄 위쪽 높이. 시트가 몇 줄까지 보일지 정할 때 쓴다: 손잡이, 탭, 제목, 슬라이더와 양 끝 글씨
export const nearbyHeaderHeight = (steps: Step[], hasTabs: boolean) => 23 + (hasTabs ? 54 : 0) + 82 + (steps.length > 1 ? 78 : 0);

const NearbyList: React.FC<NearbyListProps> = ({ steps, index, onIndexChange, metric, onMetricChange, onSelect }) => {
    const step = steps[index];
    if (!step) {
        return (
            <section aria-label="동네 월세 불러오는 중" className="animate-pulse px-5 md:px-6 md:pb-6 md:pt-2">
                <div className="mt-1.5 h-6 w-36 rounded bg-fill" />
                <div className="mb-8 mt-3 h-6 w-48 rounded bg-fill" />
                {[72, 88, 64, 80].map((w) => (
                    <div key={w} className="flex h-[52px] items-center justify-between">
                        <div className="h-4 rounded bg-fill" style={{ width: w }} />
                        <div className="h-4 w-20 rounded bg-fill" />
                    </div>
                ))}
            </section>
        );
    }

    return (
        <section aria-label="동네 월세" className="fade flex min-h-0 flex-1 flex-col md:pt-2">
            <div className="shrink-0 px-5 md:px-6">
                {onMetricChange && (
                    <div role="group" aria-label="가격 기준" className="relative mb-3.5 grid h-10 grid-cols-2 rounded-xl bg-fill p-[3px]">
                        {/* 고른 쪽으로 미끄러지는 흰 판 */}
                        <span
                            aria-hidden
                            className="absolute inset-y-[3px] left-[3px] w-[calc(50%-3px)] rounded-[9px] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.14)] transition-transform duration-300 [transition-timing-function:var(--ease)]"
                            style={{ transform: metric === "perPyeong" ? "translateX(100%)" : undefined }}
                        />
                        {(Object.keys(METRICS) as Metric[]).map((m) => (
                            <button
                                key={m}
                                type="button"
                                aria-pressed={metric === m}
                                onClick={() => onMetricChange(m)}
                                className={`relative rounded-[9px] ${metric === m ? "font-semibold" : ""}`}
                            >
                                {METRICS[m].tab}
                            </button>
                        ))}
                    </div>
                )}
                <h1 aria-live="polite" className="h-[82px] text-large font-bold tracking-[-0.02em]">
                    {stepTitle(step)}
                    <br />
                    {METRICS[metric].prefix} {formatRent(priceOf(step.places[0], metric))}만 원부터
                </h1>
                {steps.length > 1 && (
                    <div className="h-[78px]">
                        <input
                            type="range"
                            min={0}
                            max={steps.length - 1}
                            value={index}
                            onChange={(e) => onIndexChange(Number(e.target.value))}
                            style={{ "--fill": `${(index / (steps.length - 1)) * 100}%` } as React.CSSProperties}
                            className="range block h-11 w-full cursor-pointer"
                            aria-label="학교까지 걸리는 시간"
                            aria-valuetext={stepName(step)}
                        />
                        <div aria-hidden className="flex justify-between">
                            <span>{stepName(steps[0])}</span>
                            <span>{stepName(steps[steps.length - 1])}</span>
                        </div>
                    </div>
                )}
            </div>

            <ol
                key={`${metric}${index}`}
                data-scroll
                className="fade min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 tabular-nums md:max-h-[264px] md:px-3 md:pb-3"
            >
                {step.places.map((place) => (
                    <li key={place.id} className="border-b border-line last:border-0 md:border-0">
                        <button
                            type="button"
                            onClick={() => onSelect(place.id)}
                            className="flex h-[52px] w-full items-center gap-2 text-left text-title transition-colors duration-200 active:bg-fill md:h-12 md:rounded-xl md:px-3 md:text-[16px] md:hover:bg-fill"
                        >
                            <span className="min-w-0 flex-1 truncate">{place.name}</span>
                            <span className="shrink-0">{timeLabel(place)}</span>
                            <span className="w-[92px] shrink-0 text-right font-semibold">{formatRent(priceOf(place, metric))}만 원</span>
                        </button>
                    </li>
                ))}
            </ol>
        </section>
    );
};

export default NearbyList;
