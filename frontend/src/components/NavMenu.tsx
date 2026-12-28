import React, { useCallback, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useDismiss } from "../hooks/useDismiss";

const ITEM = "block px-4 py-[11px] hover:bg-fill";

const NavMenu: React.FC = () => {
    const [open, setOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const close = useCallback(() => setOpen(false), []);
    const location = useLocation();
    useDismiss(open, containerRef, close);

    return (
        <div ref={containerRef} className="relative">
            <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                aria-label="메뉴"
                className="-mr-3 flex h-11 w-11 items-center justify-center"
            >
                <svg
                    width="20"
                    height="20"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    aria-hidden
                >
                    <path d="M3 6h14M3 10h14M3 14h14" />
                </svg>
            </button>
            {open && (
                <nav
                    aria-label="메뉴"
                    className="absolute right-0 top-full z-40 mt-1 w-44 rounded-lg border border-line bg-white py-1.5 shadow-lg"
                >
                    {/* 목록은 검색 결과를 그대로 둔 채 위에 띄운다 */}
                    <Link to="/universities" state={{ backgroundLocation: location }} onClick={close} className={ITEM}>
                        대학 목록
                    </Link>
                    <Link to="/rents" onClick={close} className={ITEM}>
                        대학가 월세 순위
                    </Link>
                    <Link to="/about" onClick={close} className={ITEM}>
                        findU 소개
                    </Link>
                </nav>
            )}
        </div>
    );
};

export default NavMenu;
