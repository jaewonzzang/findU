import { RefObject, useEffect } from "react";

// 열린 메뉴를 바깥을 누르거나 Esc로 닫는다.
export function useDismiss(open: boolean, ref: RefObject<HTMLElement>, close: () => void) {
    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: MouseEvent) => {
            if (!ref.current?.contains(e.target as Node)) close();
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") close();
        };
        document.addEventListener("mousedown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("mousedown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [open, ref, close]);
}
