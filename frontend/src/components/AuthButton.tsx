// frontend/src/components/AuthButton.tsx

import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { UNIVERSITIES } from "../data/universities";
import { useAuth } from "../hooks/useAuth";
import { useFavorites } from "../hooks/useFavorites";

const AuthButton: React.FC = () => {
    const { user, loading, login, logout } = useAuth();
    const { addresses, remove, favoriteIds, toggle } = useFavorites();
    const [open, setOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const location = useLocation();

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: MouseEvent) => {
            if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") setOpen(false);
        };
        document.addEventListener("mousedown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("mousedown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [open]);

    if (loading) return null;

    const menu = "absolute right-0 top-full z-40 mt-1 w-72 rounded-lg border border-line bg-white p-4 shadow-lg";

    if (!user) {
        return (
            <div ref={containerRef} className="relative">
                <button
                    type="button"
                    onClick={() => setOpen((o) => !o)}
                    aria-expanded={open}
                    className="h-11 text-small text-sub hover:text-ink"
                >
                    로그인
                </button>
                {/* 왜 로그인하는지 먼저 말하고, 카카오 버튼은 그다음에 보여준다. */}
                {open && (
                    <div className={menu}>
                        <p className="text-small">로그인하면 집 주소와 관심 대학을 저장할 수 있어요.</p>
                        <button
                            type="button"
                            onClick={login}
                            className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-kakao text-small font-semibold text-ink"
                        >
                            {/* Kakao 심볼(말풍선) */}
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                                <path d="M12 3C6.48 3 2 6.54 2 10.9c0 2.8 1.86 5.26 4.66 6.65-.2.75-.75 2.77-.86 3.2-.13.53.2.52.41.38.17-.11 2.72-1.85 3.82-2.6.63.09 1.29.14 1.97.14 5.52 0 10-3.54 10-7.77S17.52 3 12 3z" />
                            </svg>
                            카카오 로그인
                        </button>
                    </div>
                )}
            </div>
        );
    }

    const favorites = UNIVERSITIES.filter((u) => favoriteIds.has(u.id));

    return (
        <div ref={containerRef} className="relative">
            <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                className="flex h-11 items-center gap-2 text-small"
            >
                {user.profile_image && (
                    <img src={user.profile_image} alt="" className="h-7 w-7 rounded-full object-cover" />
                )}
                <span className="font-semibold">{user.nickname}</span>
            </button>

            {open && (
                <div className={menu}>
                    <h3 className="text-small font-semibold">저장한 주소</h3>
                    {addresses.length === 0 ? (
                        <p className="mt-1 text-small text-sub">아직 없어요. 검색한 뒤 저장할 수 있어요.</p>
                    ) : (
                        <ul className="mt-1 max-h-40 overflow-y-auto text-small">
                            {addresses.map((a) => (
                                <li key={a.id} className="flex items-center justify-between gap-2">
                                    <span className="truncate" title={a.address}>
                                        {a.address}
                                    </span>
                                    <button
                                        type="button"
                                        aria-label={`${a.address} 삭제`}
                                        onClick={() => remove(a.id)}
                                        className="h-9 shrink-0 text-sub hover:text-ink"
                                    >
                                        삭제
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}

                    <h3 className="mt-4 text-small font-semibold">관심 대학</h3>
                    {favorites.length > 0 && (
                        <ul className="mt-1 max-h-40 overflow-y-auto text-small">
                            {favorites.map((u) => (
                                <li key={u.id} className="flex items-center justify-between gap-2">
                                    <span className="truncate">{u.name}</span>
                                    <button
                                        type="button"
                                        aria-label={`${u.name} 관심 대학에서 삭제`}
                                        onClick={() => toggle(u.id)}
                                        className="h-9 shrink-0 text-sub hover:text-ink"
                                    >
                                        삭제
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    {location.pathname !== "/universities" && (
                        <Link
                            to="/universities"
                            state={{ backgroundLocation: location }}
                            onClick={() => setOpen(false)}
                            className="mt-1 inline-block text-small text-accent hover:underline"
                        >
                            대학 목록에서 고르기
                        </Link>
                    )}

                    <button
                        type="button"
                        onClick={logout}
                        className="mt-4 h-11 w-full rounded-lg border border-line text-small hover:bg-fill"
                    >
                        로그아웃
                    </button>
                </div>
            )}
        </div>
    );
};

export default AuthButton;
