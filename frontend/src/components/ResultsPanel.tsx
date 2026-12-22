import React, { useEffect, useRef, useState } from "react";
import type { CommuteResult } from "../types/university";
import { UNIVERSITIES } from "../data/universities";

// 같은 이름의 대학(경희대 서울/국제 등)을 구분하려면 캠퍼스가 필요한데,
// 통학 API 응답엔 캠퍼스가 없어서 프론트 정적 데이터에서 id로 찾아 붙인다.
const CAMPUS_BY_ID = new Map<string, string>(UNIVERSITIES.map((u) => [u.id, u.campus]));

interface ResultsPanelProps {
    results: CommuteResult[]; // maxMinutes 이내로 이미 걸러지고 시간순 정렬된 결과
    loading: boolean;
    origin: string | null;
    maxMinutes: number;
    onMaxMinutesChange: (v: number) => void;
    selectedId: string | null;
    onSelect: (id: string) => void;
    saveAction: { label: string; onClick: () => void } | null;
}

const ResultsPanel: React.FC<ResultsPanelProps> = ({
    results,
    loading,
    origin,
    maxMinutes,
    onMaxMinutesChange,
    selectedId,
    onSelect,
    saveAction,
}) => {
    // 모바일 바텀시트 펼침 여부. 데스크톱에선 항상 펼쳐져 있다.
    const [expanded, setExpanded] = useState(true);
    const rowRefs = useRef(new Map<string, HTMLLIElement>());

    // 지도에서 마커를 고르면 리스트에서도 그 줄이 보이게 스크롤한다.
    useEffect(() => {
        if (!selectedId) return;
        setExpanded(true);
        const row = rowRefs.current.get(selectedId);
        row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, [selectedId]);

    return (
        <section
            aria-label="통학시간 순위"
            className={[
                "z-10 flex flex-col bg-white",
                // 모바일: 하단 시트
                "fixed inset-x-0 bottom-0 rounded-t-2xl shadow-[0_-2px_12px_rgba(0,0,0,0.12)]",
                expanded ? "h-[56dvh]" : "h-[84px]",
                "transition-[height] duration-200 ease-out",
                // 데스크톱: 왼쪽 패널의 나머지 높이
                "md:static md:h-auto md:min-h-0 md:flex-1 md:rounded-none md:border-t md:border-line md:shadow-none md:transition-none",
            ].join(" ")}
        >
            <div className="shrink-0 px-5 pb-4 pt-3 md:px-6 md:pt-5">
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <p className="truncate text-small text-sub">{origin}에서</p>
                        <h2 className="text-title font-bold" aria-live="polite">
                            {loading ? "통학 시간 계산 중" : `${maxMinutes}분 안에 ${results.length}곳`}
                        </h2>
                    </div>
                    {/* 두 버튼 모두 모바일 손가락 기준 44px 높이 */}
                    <div className="flex shrink-0 items-center">
                        {saveAction && (
                            <button
                                type="button"
                                onClick={saveAction.onClick}
                                className="h-11 text-small font-semibold text-accent hover:underline"
                            >
                                {saveAction.label}
                            </button>
                        )}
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

                <div className={expanded ? "" : "hidden md:block"}>
                    <input
                        type="range"
                        min={10}
                        max={120}
                        step={5}
                        value={maxMinutes}
                        onChange={(e) => onMaxMinutesChange(Number(e.target.value))}
                        className="mt-3 h-6 w-full cursor-pointer accent-accent"
                        aria-label="최대 통학 시간"
                        aria-valuetext={`${maxMinutes}분`}
                    />
                    <div className="flex justify-between text-small tabular-nums text-sub" aria-hidden>
                        <span>10분</span>
                        <span>120분</span>
                    </div>
                </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-line">
                {loading ? (
                    <ul aria-hidden>
                        {[38, 46, 55, 63, 70].map((w) => (
                            <li key={w} className="border-b border-line px-5 py-4 md:px-6">
                                <div className="h-[26px] w-32 rounded bg-fill" />
                                <div className="mt-2 h-3 rounded bg-fill" style={{ width: `${w}%` }} />
                            </li>
                        ))}
                    </ul>
                ) : results.length === 0 ? (
                    <p className="px-5 py-6 md:px-6">
                        {maxMinutes}분 안에 갈 수 있는 대학이 없어요. 시간을 늘려 보세요.
                    </p>
                ) : (
                    <ol>
                        {results.map((r) => {
                            const selected = r.university_id === selectedId;
                            const campus = CAMPUS_BY_ID.get(r.university_id);
                            return (
                                <li
                                    key={r.university_id}
                                    ref={(el) => {
                                        if (el) rowRefs.current.set(r.university_id, el);
                                        else rowRefs.current.delete(r.university_id);
                                    }}
                                    className="border-b border-line"
                                >
                                    <button
                                        type="button"
                                        onClick={() => onSelect(r.university_id)}
                                        aria-pressed={selected}
                                        className={`block w-full px-5 py-3.5 text-left -outline-offset-2 md:px-6 ${
                                            selected ? "bg-fill" : "hover:bg-fill"
                                        }`}
                                    >
                                        <span className="flex items-baseline justify-between gap-3">
                                            <span className="min-w-0 truncate">
                                                <span className="font-semibold">{r.university_name}</span>
                                                {campus && campus !== "본교" && (
                                                    <span className="ml-1.5 text-small text-sub">
                                                        {campus.replace("캠퍼스", "")}
                                                    </span>
                                                )}
                                            </span>
                                            <span className="shrink-0 text-title font-bold tabular-nums">
                                                {r.is_fallback && (
                                                    <span className="mr-1 text-small font-normal text-sub">추정</span>
                                                )}
                                                {r.duration_minutes}분
                                            </span>
                                        </span>
                                        <CommuteLine ratio={r.duration_minutes / maxMinutes} />
                                    </button>
                                </li>
                            );
                        })}
                    </ol>
                )}
            </div>
        </section>
    );
};

// 노선도처럼 출발지에서 학교까지를 선으로 잇는다. 선이 길수록 오래 걸린다.
const CommuteLine: React.FC<{ ratio: number }> = ({ ratio }) => (
    <span className="mt-1.5 flex h-3 items-center" aria-hidden>
        <span className="h-2 w-2 shrink-0 rounded-full bg-ink" />
        <span className="flex min-w-0 flex-1 items-center">
            <span
                className="h-[3px] bg-accent transition-[width] duration-200 ease-out"
                style={{ width: `calc((100% - 12px) * ${Math.min(1, ratio)})` }}
            />
            <span className="h-3 w-3 shrink-0 rounded-full border-[3px] border-accent bg-white" />
        </span>
    </span>
);

export default ResultsPanel;
