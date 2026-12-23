import React, { useEffect, useRef, useState } from "react";
import type { CommuteResult } from "../types/university";
import { fullUniversityName } from "../utils/universityName";

// 처음에는 가까운 몇 곳만 보여준다. 지도 이름표도 같은 학교에만 붙는다.
export const TOP_COUNT = 5;

const COLLAPSED_HEIGHT = 76;
const EXPANDED_RATIO = 0.56;

interface ResultsPanelProps {
    results: CommuteResult[]; // maxMinutes 이내로 이미 걸러지고 시간순 정렬된 결과
    loading: boolean;
    title: string;
    slider?: { minutes: number; onChange: (v: number) => void }; // 없으면 시간으로 거르지 않는다
    rents?: Map<string, number>; // 동네 id → 월세(만 원)
    note: string; // 목록 끝에 붙는 한 줄
    selectedId: string | null;
    onSelect: (id: string) => void;
    saveAction: { label: string; onClick: () => void } | null;
    showAll: boolean; // false면 가까운 몇 곳만 보여준다
    onShowAll: () => void;
}

const ResultsPanel: React.FC<ResultsPanelProps> = ({
    results,
    loading,
    title,
    slider,
    rents,
    note,
    selectedId,
    onSelect,
    saveAction,
    showAll,
    onShowAll,
}) => {
    // 모바일 바텀시트 펼침 여부. 데스크톱에선 항상 펼쳐져 있다.
    const [expanded, setExpanded] = useState(true);
    const rowRefs = useRef(new Map<string, HTMLLIElement>());

    // 손가락을 따라오는 동안의 시트 높이. 끌고 있지 않으면 null이고 CSS 높이를 쓴다.
    const [dragHeight, setDragHeight] = useState<number | null>(null);
    const dragRef = useRef<{ startY: number; startHeight: number; moved: boolean } | null>(null);

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (window.matchMedia("(min-width: 768px)").matches) return;
        if ((e.target as HTMLElement).closest("button")) return; // 버튼은 그대로 눌리게
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = {
            startY: e.clientY,
            startHeight: expanded ? window.innerHeight * EXPANDED_RATIO : COLLAPSED_HEIGHT,
            moved: false,
        };
    };
    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag) return;
        const delta = drag.startY - e.clientY;
        if (Math.abs(delta) > 6) drag.moved = true;
        if (!drag.moved) return;
        const max = window.innerHeight * EXPANDED_RATIO;
        setDragHeight(Math.max(COLLAPSED_HEIGHT, Math.min(max, drag.startHeight + delta)));
    };
    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag) return;
        dragRef.current = null;
        setDragHeight(null);
        // 40px 넘게 끌면 끈 방향으로, 거의 안 움직였으면 탭으로 보고 접고 편다.
        const delta = drag.startY - e.clientY;
        if (!drag.moved) setExpanded((v) => !v);
        else if (Math.abs(delta) > 40) setExpanded(delta > 0);
    };
    const handlePointerCancel = () => {
        dragRef.current = null;
        setDragHeight(null);
    };

    // 지도에서 목록 밖의 학교를 고르면 그 학교도 목록에 붙여 보여준다.
    const shown = showAll
        ? results
        : results.filter((r, i) => i < TOP_COUNT || r.university_id === selectedId);
    const hiddenCount = results.length - shown.length;

    // 지도에서 마커를 고르면 리스트에서도 그 줄이 보이게 스크롤한다.
    // 접어 둔 시트는 펴지 않는다. 지도를 넓게 보려고 접은 것이고, 이름과 시간은 지도에 뜬다.
    useEffect(() => {
        if (!selectedId) return;
        const row = rowRefs.current.get(selectedId);
        row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, [selectedId]);

    return (
        <section
            id="results-sheet"
            aria-label="통학시간 순위"
            style={dragHeight !== null ? { height: dragHeight } : undefined}
            className={[
                "z-10 flex flex-col bg-white",
                // 모바일: 하단 시트
                "fixed inset-x-0 bottom-0 rounded-t-2xl shadow-[0_-2px_12px_rgba(0,0,0,0.12)]",
                expanded ? "h-[56dvh]" : "h-[76px]",
                dragHeight !== null ? "" : "transition-[height] duration-200 ease-out",
                // 데스크톱: 왼쪽 패널의 나머지 높이
                "md:static md:h-auto md:min-h-0 md:flex-1 md:rounded-none md:border-t md:border-line md:shadow-none md:transition-none",
            ].join(" ")}
        >
            <div className="shrink-0 px-5 pb-3 md:px-6 md:pt-3">
                {/* 모바일 손잡이 영역: 끌거나 눌러서 접고 편다 */}
                <div
                    className="-mx-5 touch-none px-5 pb-1 pt-2 md:mx-0 md:touch-auto md:p-0"
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerCancel}
                >
                    <div className="mx-auto mb-1 h-1 w-8 rounded-full bg-line md:hidden" aria-hidden />
                    <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <h2 className="flex h-11 items-center text-title font-semibold" aria-live="polite">
                                {title}
                            </h2>
                        </div>
                        <div className="flex shrink-0 items-center">
                            <button
                                type="button"
                                onClick={() => setExpanded((v) => !v)}
                                aria-expanded={expanded}
                                aria-label={expanded ? "결과 접기" : "결과 펼치기"}
                                className="-mr-3 ml-1 flex h-11 w-11 items-center justify-center md:hidden"
                            >
                                <svg
                                    width="20"
                                    height="20"
                                    viewBox="0 0 20 20"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    aria-hidden
                                    className={expanded ? "" : "rotate-180"}
                                >
                                    <path d="m4 7 6 6 6-6" />
                                </svg>
                            </button>
                        </div>
                    </div>
                </div>

                {slider && (
                    <div className={expanded || dragHeight !== null ? "" : "hidden md:block"}>
                        <input
                            type="range"
                            min={10}
                            max={120}
                            step={5}
                            value={slider.minutes}
                            onChange={(e) => slider.onChange(Number(e.target.value))}
                            style={{ "--fill": `${((slider.minutes - 10) / 110) * 100}%` } as React.CSSProperties}
                            className="range h-9 w-full cursor-pointer"
                            aria-label="최대 통학 시간"
                            aria-valuetext={`${slider.minutes}분`}
                        />
                    </div>
                )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {loading ? (
                    <ul aria-hidden>
                        {[112, 96, 128, 104, 120].map((w) => (
                            <li key={w} className="flex h-11 items-center justify-between px-5 md:px-6">
                                <div className="h-4 rounded bg-fill" style={{ width: w }} />
                                <div className="h-4 w-10 rounded bg-fill" />
                            </li>
                        ))}
                    </ul>
                ) : results.length === 0 && slider ? (
                    <p className="px-5 py-6 md:px-6">
                        {slider.minutes}분 안에 갈 수 있는 대학이 없어요.{" "}
                        {slider.minutes < 120 ? "시간을 늘려 보세요." : "서울·수도권 대학만 있어서 먼 곳은 나오지 않아요."}
                    </p>
                ) : (
                    <>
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
                                    >
                                        <button
                                            type="button"
                                            onClick={() => onSelect(r.university_id)}
                                            aria-pressed={selected}
                                            className={`block w-full px-5 py-[11px] text-left -outline-offset-2 md:px-6 ${
                                                selected ? "bg-fill" : "hover:bg-fill"
                                            }`}
                                        >
                                            <span className="flex items-center justify-between gap-3 leading-[22px]">
                                                <span className="min-w-0 truncate">
                                                    {fullUniversityName(r.university_id, r.university_name)}
                                                </span>
                                                <span className="flex shrink-0 tabular-nums">
                                                    {rents?.has(r.university_id) && (
                                                        <span>월세 {rents.get(r.university_id)}만</span>
                                                    )}
                                                    <span className="w-14 text-right font-medium">
                                                        {r.duration_minutes}분
                                                    </span>
                                                </span>
                                            </span>
                                            {selected && <span className="mt-0.5 block text-small">{r.route_summary}</span>}
                                        </button>
                                    </li>
                                );
                            })}
                        </ol>
                        {hiddenCount > 0 && (
                            <button
                                type="button"
                                onClick={onShowAll}
                                className="h-11 w-full px-5 text-left font-medium text-accent -outline-offset-2 hover:bg-fill md:px-6"
                            >
                                {hiddenCount}곳 더 보기
                            </button>
                        )}
                        {hiddenCount === 0 && (
                            <div className="px-5 pb-6 pt-3 md:px-6">
                                <p className="text-small">{note}</p>
                                {saveAction && (
                                    <button
                                        type="button"
                                        onClick={saveAction.onClick}
                                        className="h-11 font-medium text-accent hover:underline"
                                    >
                                        {saveAction.label}
                                    </button>
                                )}
                            </div>
                        )}
                    </>
                )}
            </div>

        </section>
    );
};

export default ResultsPanel;
