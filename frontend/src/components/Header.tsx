import React from "react";
import { Link, useLocation } from "react-router-dom";
import AuthButton from "./AuthButton";
import Logo from "./Logo";

const Header: React.FC = () => {
    const location = useLocation();

    const linkClass = (path: string) =>
        location.pathname === path ? "font-medium" : "text-sub hover:text-ink";

    return (
        <header className="sticky top-0 z-40 border-b border-line bg-white">
            <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-6 px-5">
                <Link to="/" aria-label="findU 처음으로">
                    <Logo className="h-[22px]" />
                </Link>
                <nav className="relative flex items-center gap-3 whitespace-nowrap text-small sm:gap-5">
                    <Link to="/universities" className={linkClass("/universities")}>
                        대학 목록
                    </Link>
                    <Link to="/rents" className={linkClass("/rents")}>
                        월세 순위
                    </Link>
                    <Link to="/about" className={linkClass("/about")}>
                        소개
                    </Link>
                    <AuthButton />
                </nav>
            </div>
        </header>
    );
};

export default Header;
