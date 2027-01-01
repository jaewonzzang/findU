import React, { useCallback, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useDismiss } from "../hooks/useDismiss";
import RoundButton from "./RoundButton";

const ITEM = "block rounded-xl px-3.5 py-[11px] hover:bg-fill active:bg-fill";

const NavMenu: React.FC = () => {
    const [open, setOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const close = useCallback(() => setOpen(false), []);
    const location = useLocation();
    const commuting = location.pathname === "/commute";
    useDismiss(open, containerRef, close);

    return (
        <div ref={containerRef} className="relative">
            <RoundButton icon="menu" label="메뉴" onClick={() => setOpen((o) => !o)} aria-expanded={open} />
            {open && (
                <nav
                    aria-label="메뉴"
                    className="menu-in absolute bottom-full right-0 z-40 mb-2 w-48 origin-bottom-right rounded-2xl bg-white p-1.5 shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_12px_32px_rgba(0,0,0,0.16)] md:bottom-auto md:top-full md:mb-0 md:mt-1 md:origin-top-right"
                >
                    <Link to={commuting ? "/" : "/commute"} onClick={close} className={ITEM}>
                        {commuting ? "대학 근처 월세" : "집에서 가까운 대학"}
                    </Link>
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
