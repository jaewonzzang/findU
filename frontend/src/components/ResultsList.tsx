import React, { useEffect, useRef } from "react";
import type { CommuteResult } from "../types/university";
import { formatRent } from "../utils/pages";
import { fullUniversityName } from "../utils/universityName";

// 처음에는 가까운 몇 곳만 보여준다. 지도에서도 같은 학교에만 숫자가 붙는다.
export const TOP_COUNT = 5;

interface ResultsListProps {
    results: CommuteResult[]; // maxMinutes 이내로 이미 걸러지고 시간순 정렬된 결과
    loading: boolean;
    title: string;
    slider?: { minutes: number; onChange: (v: number) => void }; // 없으면 시간으로 거르지 않는다
    rents?: Map<string, number>; // 동네 id → 월세(만 원)
    selectedId: string | null;
    onSelect: (id: string) => void;
    showAll: boolean; // false면 가까운 몇 곳만 보여준다
    onShowAll: () => void;
    saveAction: { label: string; onClick: () => void } | null;
    children?: React.ReactNode; // 저장하려고 로그인 방법을 고를 때
}

const showOnOpen = (el: HTMLElement | null) => el?.scrollIntoView({ block: "end", behavior: "smooth" });

const TEXT_BUTTON = "h-[52px] text-title font-semibold transition-opacity active:opacity-50 md:h-12 md:text-[16px]";

const ResultsList: React.FC<ResultsListProps> = ({
    results,
    loading,
    title,
    slider,
    rents,
    selectedId,
    onSelect,
    showAll,
    onShowAll,
    saveAction,
    children,
}) => {
    const rowRefs = useRef(new Map<string, HTMLLIElement>());

    // 지도에서 목록 밖의 학교를 고르면 그 학교도 목록에 붙여 보여준다.
    const shown = showAll ? results : results.filter((r, i) => i < TOP_COUNT || r.university_id === selectedId);
    const hiddenCount = results.length - shown.length;

    // 지도에서 핀을 고르면 목록에서도 그 줄이 보이게 스크롤한다.
    useEffect(() => {
        if (selectedId) rowRefs.current.get(selectedId)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, [selectedId]);

    return (
        <section aria-label="통학시간 순위" className="flex min-h-0 flex-1 flex-col md:mt-3">
            <div className="shrink-0 px-5 md:px-6">
                <h2 data-drag aria-live="polite" className="-mx-5 flex h-11 touch-none items-center px-5 text-large font-bold tracking-[-0.02em] md:mx-0 md:px-0">
                    {title}
                </h2>
                {slider && (
                    <input
                        type="range"
                        min={10}
                        max={120}
                        value={slider.minutes}
                        onChange={(e) => slider.onChange(Number(e.target.value))}
                        style={{ "--fill": `${((slider.minutes - 10) / 110) * 100}%` } as React.CSSProperties}
                        className="range my-1 h-11 w-full cursor-pointer"
                        aria-label="최대 통학 시간"
                        aria-valuetext={`${slider.minutes}분`}
                    />
                )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 md:px-3 md:pb-3">
                {loading ? (
                    <ul aria-hidden className="md:px-3">
                        {[112, 96, 128, 104, 120].map((w) => (
                            <li key={w} className="flex h-[52px] animate-pulse items-center justify-between md:h-12">
                                <div className="h-4 rounded bg-fill" style={{ width: w }} />
                                <div className="h-4 w-10 rounded bg-fill" />
                            </li>
                        ))}
                    </ul>
                ) : results.length === 0 && slider ? (
                    <p className="py-4 md:px-3">
                        {slider.minutes}분 안에 갈 수 있는 대학이 없어요.{" "}
                        {slider.minutes < 120 ? "시간을 늘려 보세요." : "서울·수도권 대학만 있어서 먼 곳은 나오지 않아요."}
                    </p>
                ) : (
                    <div className="enter">
                        <ol>
                            {shown.map((r) => {
                                const selected = r.university_id === selectedId;
                                return (
                                    <li
                                        key={r.university_id}
                                        ref={(el) => {
                                            if (el) rowRefs.current.set(r.university_id, el);
                                            else rowRefs.current.delete(r.university_id);
                                        }}
                                        className="border-b border-line md:border-0"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => onSelect(r.university_id)}
                                            aria-pressed={selected}
                                            className={`flex h-[52px] w-full items-center justify-between gap-3 text-left text-title transition-colors duration-200 active:bg-fill md:h-12 md:rounded-xl md:px-3 md:text-[16px] md:hover:bg-fill ${
                                                selected ? "font-semibold md:bg-fill" : ""
                                            }`}
                                        >
                                            <span className="min-w-0 truncate">
                                                {fullUniversityName(r.university_id, r.university_name)}
                                            </span>
                                            <span className="flex shrink-0 tabular-nums">
                                                {rents?.has(r.university_id) && (
                                                    <span>{formatRent(rents.get(r.university_id)!)}만 원</span>
                                                )}
                                                <span className="w-16 text-right font-semibold">{r.duration_minutes}분</span>
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ol>
                        {(hiddenCount > 0 || saveAction) && (
                            <div className="flex justify-between md:px-3">
                                {hiddenCount > 0 && (
                                    <button type="button" onClick={onShowAll} className={TEXT_BUTTON}>
                                        모두 보기
                                    </button>
                                )}
                                {saveAction && (
                                    <button type="button" onClick={saveAction.onClick} className={TEXT_BUTTON}>
                                        {saveAction.label}
                                    </button>
                                )}
                            </div>
                        )}
                        {children && (
                            // 목록 아래에 열리니 보이는 곳까지 내려 준다
                            <div ref={showOnOpen} className="enter md:px-3 md:pb-2">
                                {children}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </section>
    );
};

export default ResultsList;
