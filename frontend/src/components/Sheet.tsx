import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMobile } from "../hooks/useMobile";

const COLLAPSED = 92;
const HALF = 0.58;
const TOP_GAP = 100; // 다 펼쳐도 위의 검색창과 네이버 표시는 가리지 않는다

interface SheetProps {
    // fit: 내용만큼, list: 접기·반·전체 세 단계
    mode: "fit" | "list";
    listHeight: number; // 목록이 짧으면 이만큼만 올라온다
    openKey: string; // 바뀌면 접어 둔 목록도 다시 반만큼 편다
    onDismiss?: () => void; // fit일 때 아래로 끌면 닫는다
    children: React.ReactNode;
}

// 휴대폰에서는 아래에서 올라오는 시트, PC에서는 왼쪽에 뜬 카드.
// 지도는 data-height를 읽어 시트에 가리지 않는 곳에 학교를 맞춘다. 움직이는 중에도 도착할 높이가 적혀 있다.
const Sheet: React.FC<SheetProps> = ({ mode, listHeight, openKey, onDismiss, children }) => {
    const mobile = useMobile();
    const sheetRef = useRef<HTMLElement>(null);
    const innerRef = useRef<HTMLDivElement>(null);
    const [fitHeight, setFitHeight] = useState<number | null>(null);
    const [screen, setScreen] = useState(() => window.innerHeight);
    const [step, setStep] = useState(1);
    const [dragHeight, setDragHeight] = useState<number | null>(null);
    const drag = useRef<{ y: number; height: number; moved: boolean; last: number; at: number; speed: number } | null>(null);

    const half = Math.min(Math.round(screen * HALF), listHeight);
    const full = Math.max(half, Math.min(screen - TOP_GAP, listHeight));
    const steps = [COLLAPSED, half, full];
    const height = mode === "list" ? steps[step] : fitHeight;

    useEffect(() => {
        const onResize = () => setScreen(window.innerHeight);
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, []);

    useLayoutEffect(() => setStep(1), [openKey]);

    useLayoutEffect(() => {
        const inner = innerRef.current;
        if (mode !== "fit" || !inner) return;
        const measure = () => {
            sheetRef.current!.dataset.height = String(inner.offsetHeight);
            setFitHeight(inner.offsetHeight);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(inner);
        return () => observer.disconnect();
    }, [mode]);

    useLayoutEffect(() => {
        if (mode === "list") sheetRef.current!.dataset.height = String(height);
    }, [mode, height]);

    const onPointerDown = (e: React.PointerEvent) => {
        const target = e.target as HTMLElement;
        if (!mobile || !target.closest("[data-drag]") || target.closest("button, input, a")) return;
        sheetRef.current!.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, height: height ?? 0, moved: false, last: e.clientY, at: e.timeStamp, speed: 0 };
    };
    const onPointerMove = (e: React.PointerEvent) => {
        const d = drag.current;
        if (!d) return;
        const up = d.y - e.clientY;
        if (Math.abs(up) > 6) d.moved = true;
        if (!d.moved) return;
        d.speed = (d.last - e.clientY) / Math.max(1, e.timeStamp - d.at);
        d.last = e.clientY;
        d.at = e.timeStamp;
        const [min, max] = mode === "list" ? [COLLAPSED, full] : [COLLAPSED, d.height];
        const next = d.height + up;
        // 끝을 넘으면 조금만 따라온다
        setDragHeight(next > max ? max + (next - max) * 0.2 : Math.max(min, next));
    };
    const onPointerUp = (e: React.PointerEvent) => {
        const d = drag.current;
        if (!d) return;
        drag.current = null;
        setDragHeight(null);
        const up = d.y - e.clientY;
        if (mode === "fit") {
            if (d.moved && (up < -80 || d.speed < -0.35)) onDismiss?.();
            return;
        }
        if (!d.moved) return setStep((s) => (s === 0 ? 1 : 0));
        if (Math.abs(d.speed) > 0.35) return setStep((s) => Math.max(0, Math.min(2, s + Math.sign(d.speed))));
        const at = d.height + up;
        setStep(steps.reduce((best, h, i) => (Math.abs(h - at) < Math.abs(steps[best] - at) ? i : best), 0));
    };
    const onPointerCancel = () => {
        drag.current = null;
        setDragHeight(null);
    };

    return (
        <main
            id="sheet"
            ref={sheetRef}
            style={mobile ? { height: dragHeight ?? height ?? undefined } : undefined}
            data-dragging={dragHeight !== null || undefined}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            className="sheet fixed inset-x-0 bottom-0 z-20 rounded-t-[22px] bg-white shadow-[0_-4px_24px_rgba(0,0,0,0.12)] md:absolute md:bottom-auto md:left-4 md:right-auto md:top-4 md:flex md:max-h-[calc(100dvh-32px)] md:w-[344px] md:rounded-[22px] md:shadow-[0_1px_3px_rgba(0,0,0,0.12),0_6px_20px_rgba(0,0,0,0.1)]"
        >
            {/* 지도에 있는 네이버 표시는 시트에 가려서 시트 위에 한 번 더 보여준다 */}
            <div className="pointer-events-none absolute bottom-full left-4 mb-2 flex items-center gap-2 md:hidden">
                <img src="https://ssl.pstatic.net/static/maps/mantle/2x/new-naver-logo-normal.png" alt="NAVER" width={46} height={11} onError={(e) => (e.currentTarget.hidden = true)} />
                <span className="text-[11px] leading-none">© NAVER Corp.</span>
            </div>
            <div ref={innerRef} className={`w-full md:flex md:min-h-0 md:flex-col ${mode === "list" ? "flex h-full flex-col" : ""}`}>
                <div data-drag className="shrink-0 touch-none pb-2.5 pt-2 md:hidden">
                    {mode === "list" ? (
                        <button
                            type="button"
                            onClick={() => setStep((s) => (s === 0 ? 1 : 0))}
                            aria-expanded={step > 0}
                            aria-label={step > 0 ? "목록 접기" : "목록 펼치기"}
                            className="pointer-events-none mx-auto block h-[5px] w-9 rounded-full bg-line"
                        />
                    ) : (
                        <div className="mx-auto h-[5px] w-9 rounded-full bg-line" />
                    )}
                </div>
                {children}
            </div>
        </main>
    );
};

export default Sheet;
