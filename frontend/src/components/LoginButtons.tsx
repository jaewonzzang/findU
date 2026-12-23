import React from "react";
import { Link } from "react-router-dom";
import type { LoginProvider } from "../api";
import { useAuth } from "../hooks/useAuth";

// 색과 로고는 각 회사의 로그인 버튼 지침을 따른다.
const BUTTONS: Record<LoginProvider, { label: string; style: string; logo: React.ReactNode }> = {
    kakao: {
        label: "카카오 로그인",
        style: "border-transparent bg-kakao text-ink",
        logo: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M12 3C6.48 3 2 6.54 2 10.9c0 2.8 1.86 5.26 4.66 6.65-.2.75-.75 2.77-.86 3.2-.13.53.2.52.41.38.17-.11 2.72-1.85 3.82-2.6.63.09 1.29.14 1.97.14 5.52 0 10-3.54 10-7.77S17.52 3 12 3z" />
            </svg>
        ),
    },
    naver: {
        label: "네이버 로그인",
        style: "border-transparent bg-naver text-white",
        logo: (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M16.27 12.85 7.38 0H0v24h7.73V11.16L16.62 24H24V0h-7.73z" />
            </svg>
        ),
    },
    google: {
        label: "Google로 로그인",
        style: "border-[#747775] bg-white text-[#1F1F1F]",
        logo: <img src="https://developers.google.com/identity/images/g-logo.png" alt="" className="h-[18px] w-auto" />,
    },
};

const LoginButtons: React.FC<{ onLogin: (provider: LoginProvider) => void }> = ({ onLogin }) => {
    const { providers, lastProvider } = useAuth();
    // 버튼이 하나뿐이면 고를 게 없으니 표시하지 않는다.
    const marked = providers.length > 1 ? lastProvider : null;
    return (
        <div className="space-y-2">
            {providers.map((provider) => {
                const { label, style, logo } = BUTTONS[provider];
                return (
                    <button
                        key={provider}
                        type="button"
                        onClick={() => onLogin(provider)}
                        className={`flex h-11 w-full items-center gap-2 rounded-lg border px-4 text-small font-medium ${style}`}
                    >
                        <span className="flex w-[18px] justify-center">{logo}</span>
                        {label}
                        {provider === marked && <span className="ml-auto">최근 로그인</span>}
                    </button>
                );
            })}
            <p className="text-small">
                로그인 상태를 기억하려고 쿠키를 2주 동안 써요.{" "}
                <Link to="/privacy" className="underline">
                    개인정보처리방침
                </Link>
            </p>
        </div>
    );
};

export default LoginButtons;
