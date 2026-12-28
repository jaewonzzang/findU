// frontend/src/components/AuthButton.tsx

import React, { useCallback, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { UNIVERSITIES } from "../data/universities";
import { LoginProvider } from "../api";
import LoginButtons from "./LoginButtons";
import { useAuth } from "../hooks/useAuth";
import { useDismiss } from "../hooks/useDismiss";
import { useFavorites } from "../hooks/useFavorites";
import { fullUniversityName } from "../utils/universityName";

// onLogin: 로그인하고 돌아왔을 때 이어갈 일이 있는 화면에서 넘긴다.
// inSheet: 휴대폰에서는 시트가 화면 아래에 있어 메뉴를 위로 편다.
const AuthButton: React.FC<{ onLogin?: (provider: LoginProvider) => void; inSheet?: boolean }> = ({ onLogin, inSheet }) => {
    const { user, loading, login, logout } = useAuth();
    const { addresses, remove, favoriteIds, toggle } = useFavorites();
    const [open, setOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const location = useLocation();

    const close = useCallback(() => setOpen(false), []);
    useDismiss(open, containerRef, close);

    if (loading) return null;

    // 부모(relative)의 오른쪽 끝에 맞춘다. 옆에 메뉴 버튼이 있어도 좁은 화면에서 잘리지 않게.
    const menu = `menu-in absolute right-0 z-40 w-72 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_12px_32px_rgba(0,0,0,0.16)] ${
        inSheet
            ? "bottom-full mb-2 origin-bottom-right md:bottom-auto md:top-full md:mb-0 md:mt-1 md:origin-top-right"
            : "top-full mt-1 origin-top-right"
    }`;

    if (!user) {
        return (
            <div ref={containerRef}>
                <button
                    type="button"
                    onClick={() => setOpen((o) => !o)}
                    aria-expanded={open}
                    className={`h-11 font-medium ${inSheet ? "px-2 text-body" : "text-small"}`}
                >
                    로그인
                </button>
                {/* 왜 로그인하는지 먼저 말하고, 버튼은 그다음에 보여준다. */}
                {open && (
                    <div className={menu}>
                        <p className="text-small">로그인하면 집 주소와 관심 대학을 저장할 수 있어요.</p>
                        <div className="mt-3">
                            <LoginButtons onLogin={onLogin ?? login} />
                        </div>
                    </div>
                )}
            </div>
        );
    }

    const favorites = UNIVERSITIES.filter((u) => favoriteIds.has(u.id));

    return (
        <div ref={containerRef}>
            <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                className={`flex h-11 items-center gap-2 ${inSheet ? "px-2 text-body" : "text-small"}`}
            >
                {user.profile_image && (
                    <img src={user.profile_image} alt="" className={`rounded-full object-cover ${inSheet ? "h-10 w-10" : "h-7 w-7"}`} />
                )}
                <span className={inSheet && user.profile_image ? "sr-only" : "font-medium"}>{user.nickname || "내 정보"}</span>
            </button>

            {open && (
                <div className={menu}>
                    <h3 className="text-small font-medium">저장한 주소</h3>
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

                    <h3 className="mt-4 text-small font-medium">관심 대학</h3>
                    {favorites.length > 0 && (
                        <ul className="mt-1 max-h-40 overflow-y-auto text-small">
                            {favorites.map((u) => (
                                <li key={u.id} className="flex items-center justify-between gap-2">
                                    <span className="truncate">{fullUniversityName(u.id, u.name)}</span>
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
                            className="mt-1 inline-block text-small font-medium underline-offset-4 hover:underline"
                        >
                            대학 목록에서 고르기
                        </Link>
                    )}

                    <button
                        type="button"
                        onClick={() => logout().catch(() => {})}
                        className="mt-4 h-11 w-full rounded-xl bg-fill text-small font-medium hover:bg-line"
                    >
                        로그아웃
                    </button>
                </div>
            )}
        </div>
    );
};

export default AuthButton;
