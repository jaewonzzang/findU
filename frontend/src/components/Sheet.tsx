import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMobile } from "../hooks/useMobile";

const HALF = 0.58;
const TOP_GAP = 100; // 다 펼쳐도 위의 검색창과 네이버 표시는 가리지 않는다
const FLICK = 0.35; // px/ms. 이보다 빠르게 튕기면 다음 단계로 넘어간다

interface SheetProps {
    // fit: 내용만큼, list: 화면의 반쯤. 둘 다 접고 더 펼칠 수 있다
    mode: "fit" | "list";
    listHeight: number; // 목록이 짧으면 이만큼만 올라온다
    restHeight?: number; // 처음에는 이만큼만 올라온다. 없으면 화면의 반쯤
    foldedHeight?: number; // 접었을 때 제목이 보이는 높이
    openKey: string; // 바뀌면 접어 둔 시트도 처음 높이로 편다
    expanded?: boolean; // fit일 때 내용을 더 보여주는 중인지
    onExpand?: () => void; // 위로 끌면 내용을 더 보여준다. 더 보여줄 게 없으면 넘기지 않는다
    onRest?: () => void; // 다시 처음 높이로 내려왔을 때
    onDismiss?: () => void; // 접은 상태에서 더 내리면 닫는다
    children: React.ReactNode;
}

interface Drag {
    x: number;
    y: number;
    target: Element;
    height: number;
    state: "waiting" | "dragging" | "ignored";
    last: number;
    at: number;
    speed: number;
    expanded: boolean; // 이번에 끌면서 내용을 더 펼쳤다
}

// 휴대폰에서는 아래에서 올라오는 시트, PC에서는 왼쪽에 뜬 카드.
// 네이버 지도처럼 시트 어디를 잡고 끌어도 움직인다. 다 펼친 뒤에는 목록이 스크롤된다.
// 지도는 data-height를 읽어 시트에 가리지 않는 곳에 학교를 맞춘다. 움직이는 중에도 도착할 높이가 적혀 있다.
const Sheet: React.FC<SheetProps> = ({ mode, listHeight, restHeight, foldedHeight, openKey, expanded = false, onExpand, onRest, onDismiss, children }) => {
    const mobile = useMobile();
    const sheetRef = useRef<HTMLElement>(null);
    const innerRef = useRef<HTMLDivElement>(null);
    const [fit, setFit] = useState<{ rest: number | null; full: number }>({ rest: null, full: 0 });
    const [screen, setScreen] = useState(() => window.innerHeight);
    const [step, setStep] = useState(1);
    const [dragHeight, setDragHeight] = useState<number | null>(null);

    const collapsed = foldedHeight ?? (mode === "list" ? 92 : 76);
    const rest = mode === "list" ? Math.min(Math.round(screen * HALF), restHeight ?? listHeight, listHeight) : fit.rest;
    const full = Math.max(rest ?? 0, Math.min(screen - TOP_GAP, mode === "list" ? listHeight : fit.full));
    const height = rest === null ? null : [collapsed, rest, full][step];

    useEffect(() => {
        const onResize = () => setScreen(window.innerHeight);
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, []);

    useLayoutEffect(() => setStep(1), [openKey]);

    useLayoutEffect(() => {
        if (height !== null) sheetRef.current!.dataset.height = String(height);
    }, [height]);

    useLayoutEffect(() => {
        const inner = innerRef.current;
        if (mode !== "fit" || !inner) return;
        const measure = () => {
            const h = inner.offsetHeight;
            setFit((f) => (expanded ? { ...f, full: h } : { rest: h, full: h }));
        };
        measure();
        // 지도가 이 화면에 맞춰 움직이기 전에 새 높이를 먼저 적어 둔다
        sheetRef.current!.dataset.height = String(inner.offsetHeight);
        const observer = new ResizeObserver(measure);
        observer.observe(inner);
        return () => observer.disconnect();
    }, [mode, expanded]);

    const goTo = (next: number) => {
        setStep(next);
        if (next < 2) onRest?.();
    };
    const toggle = () => goTo(step === 0 ? 1 : 0);

    // 손가락을 따라가는 동안 이벤트 함수는 그대로 두고 최신 값만 꺼내 쓴다.
    const now = { collapsed, rest: rest ?? 0, full, step, height: height ?? 0, onExpand, onDismiss, goTo };
    const latest = useRef(now);
    latest.current = now;

    useEffect(() => {
        const sheet = sheetRef.current!;
        if (!mobile) return;
        let drag: Drag | null = null;
        let blockClick = false;

        const start = (target: EventTarget | null, x: number, y: number, at: number) => {
            const el = target as Element;
            drag = null;
            if (el.closest("input[type=range], [data-no-drag]")) return;
            drag = { x, y, target: el, height: latest.current.height, state: "waiting", last: y, at, speed: 0, expanded: false };
        };

        // 시트를 끌 차례인지, 목록을 스크롤할 차례인지 처음 움직인 방향으로 정한다.
        const decide = (d: Drag, x: number, y: number): Drag["state"] => {
            const dx = x - d.x;
            const dy = y - d.y;
            if (Math.abs(dx) > Math.abs(dy)) return "ignored";
            const scroller = d.target.closest<HTMLElement>("[data-scroll]");
            if (!scroller) return "dragging";
            if (dy > 0) return scroller.scrollTop > 0 ? "ignored" : "dragging";
            const { height: h, full: max, onExpand: more } = latest.current;
            return h < max || more ? "dragging" : "ignored";
        };

        // 시트를 움직였으면 true
        const move = (x: number, y: number, at: number) => {
            const d = drag;
            if (!d || d.state === "ignored") return false;
            if (d.state === "waiting") {
                if (Math.abs(x - d.x) < 3 && Math.abs(y - d.y) < 3) return false;
                d.state = decide(d, x, y);
                if (d.state !== "dragging") return false;
            }
            const { collapsed: min, full: max, onExpand: more } = latest.current;
            const up = d.y - y;
            if (up > 16 && d.height >= max && more && !d.expanded) {
                d.expanded = true;
                more();
            }
            if (at > d.at) d.speed = (d.last - y) / (at - d.at);
            d.last = y;
            d.at = at;
            const next = d.height + up;
            // 끝을 넘으면 조금만 따라온다. 내용을 막 펼쳤으면 높이를 잴 때까지 그대로 따라온다.
            const over = d.expanded && max <= d.height ? Math.max(max, next) : max;
            setDragHeight(next > over ? over + (next - over) * 0.2 : next < min ? min - (min - next) * 0.4 : next);
            return true;
        };

        const end = (at: number) => {
            const d = drag;
            drag = null;
            if (!d || d.state !== "dragging") return;
            setDragHeight(null);
            blockClick = true;
            setTimeout(() => (blockClick = false));
            const l = latest.current;
            const top = l.full > l.rest || d.expanded ? 2 : 1;
            const from = Math.min(l.step, top);
            const speed = at - d.at > 80 ? 0 : d.speed; // 멈췄다가 놓으면 튕긴 게 아니다
            const up = d.y - d.last;
            if (from === 0 && l.onDismiss && (up < -24 || speed < -FLICK)) return l.onDismiss();
            if (Math.abs(speed) > FLICK) return l.goTo(Math.max(0, Math.min(top, from + Math.sign(speed))));
            if (d.expanded && up > 60) return l.goTo(2);
            const heights = [l.collapsed, l.rest, l.full].slice(0, top + 1);
            const landed = d.height + up;
            l.goTo(heights.reduce((best, h, i) => (Math.abs(h - landed) < Math.abs(heights[best] - landed) ? i : best), 0));
        };

        const onTouchStart = (e: TouchEvent) => {
            if (e.touches.length > 1) return end(e.timeStamp);
            start(e.target, e.touches[0].clientX, e.touches[0].clientY, e.timeStamp);
        };
        const onTouchMove = (e: TouchEvent) => {
            // 막지 않으면 브라우저가 페이지를 대신 움직인다
            if (move(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp) && e.cancelable) e.preventDefault();
        };
        const onTouchEnd = (e: TouchEvent) => end(e.timeStamp);

        // 창을 좁힌 PC에서는 마우스로 끈다
        const onMouseMove = (e: MouseEvent) => {
            if (move(e.clientX, e.clientY, e.timeStamp)) e.preventDefault();
        };
        const onMouseUp = (e: MouseEvent) => {
            window.removeEventListener("mousemove", onMouseMove);
            window.removeEventListener("mouseup", onMouseUp);
            end(e.timeStamp);
        };
        const onMouseDown = (e: MouseEvent) => {
            if (e.button !== 0) return;
            start(e.target, e.clientX, e.clientY, e.timeStamp);
            if (!drag) return;
            window.addEventListener("mousemove", onMouseMove);
            window.addEventListener("mouseup", onMouseUp);
        };
        const onClick = (e: MouseEvent) => {
            if (blockClick) {
                e.preventDefault();
                e.stopPropagation();
                return;
            }
            // 접힌 시트는 어디를 눌러도 펴진다
            const l = latest.current;
            if (l.step === 0 && !(e.target as Element).closest("button, input, a, [data-no-drag]")) l.goTo(1);
        };

        sheet.addEventListener("touchstart", onTouchStart, { passive: true });
        sheet.addEventListener("touchmove", onTouchMove, { passive: false });
        sheet.addEventListener("touchend", onTouchEnd);
        sheet.addEventListener("touchcancel", onTouchEnd);
        sheet.addEventListener("mousedown", onMouseDown);
        sheet.addEventListener("click", onClick, true);
        return () => {
            sheet.removeEventListener("touchstart", onTouchStart);
            sheet.removeEventListener("touchmove", onTouchMove);
            sheet.removeEventListener("touchend", onTouchEnd);
            sheet.removeEventListener("touchcancel", onTouchEnd);
            sheet.removeEventListener("mousedown", onMouseDown);
            sheet.removeEventListener("click", onClick, true);
            window.removeEventListener("mousemove", onMouseMove);
            window.removeEventListener("mouseup", onMouseUp);
            setDragHeight(null);
        };
    }, [mobile]);

    return (
        <main
            id="sheet"
            ref={sheetRef}
            style={mobile ? { height: dragHeight ?? height ?? undefined } : undefined}
            data-dragging={dragHeight !== null || undefined}
            className="sheet fixed select-none md:select-auto inset-x-0 bottom-0 z-20 rounded-t-[22px] bg-white shadow-[0_-4px_24px_rgba(0,0,0,0.12)] md:absolute md:bottom-auto md:left-4 md:right-auto md:top-4 md:flex md:max-h-[calc(100dvh-32px)] md:w-[344px] md:rounded-[22px] md:shadow-[0_1px_3px_rgba(0,0,0,0.12),0_6px_20px_rgba(0,0,0,0.1)]"
        >
            {/* 지도에 있는 네이버 표시는 시트에 가려서 시트 위에 한 번 더 보여준다 */}
            <div className="pointer-events-none absolute bottom-full left-4 mb-2 flex items-center gap-2 md:hidden">
                <img src="https://ssl.pstatic.net/static/maps/mantle/2x/new-naver-logo-normal.png" alt="NAVER" width={46} height={11} onError={(e) => (e.currentTarget.hidden = true)} />
                <span className="text-[11px] leading-none">© NAVER Corp.</span>
            </div>
            <div ref={innerRef} className={`w-full md:flex md:min-h-0 md:flex-col ${mode === "list" ? "flex h-full flex-col" : ""}`}>
                <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={step > 0}
                    aria-label={step > 0 ? "접기" : "펼치기"}
                    className="block h-[23px] w-full shrink-0 pb-2.5 pt-2 md:hidden"
                >
                    <span className="mx-auto block h-[5px] w-9 rounded-full bg-line" />
                </button>
                {children}
            </div>
        </main>
    );
};

export default Sheet;
