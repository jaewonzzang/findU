// frontend/src/components/CookieConsent.tsx
import React, { useEffect, useState } from "react";

const COOKIE_NAME = "cookie_consent";
// 백엔드 세션(SESSION_MAX_AGE)과 같은 5분. 동의 기록도 세션보다 오래 남기지 않는다.
const MAX_AGE_SECONDS = 300;

function readConsent(): string | null {
    const hit = document.cookie
        .split("; ")
        .find((row) => row.startsWith(`${COOKIE_NAME}=`));
    return hit ? hit.slice(COOKIE_NAME.length + 1) : null;
}

function writeConsent(value: "1" | "0") {
    document.cookie = `${COOKIE_NAME}=${value}; path=/; max-age=${MAX_AGE_SECONDS}; samesite=lax`;
}

const CookieConsent: React.FC = () => {
    const [answered, setAnswered] = useState(true);

    useEffect(() => {
        setAnswered(readConsent() !== null);
        // 5분 뒤 쿠키가 만료되면 다시 물어본다.
        const timer = setInterval(() => setAnswered(readConsent() !== null), 10_000);
        return () => clearInterval(timer);
    }, []);

    if (answered) return null;

    const answer = (value: "1" | "0") => {
        writeConsent(value);
        setAnswered(true);
    };

    return (
        <div className="fixed inset-x-3 bottom-3 z-50 rounded-lg border border-line bg-white p-4 shadow-lg md:left-auto md:right-3 md:w-[400px]">
            <p className="text-small">
                로그인 상태를 유지하는 데만 쿠키를 써요. 5분 뒤 자동으로 지워져요.
            </p>
            <div className="mt-3 flex justify-end gap-2 text-small font-semibold">
                <button type="button" onClick={() => answer("0")} className="h-11 rounded-lg px-4 hover:bg-fill">
                    거부
                </button>
                <button type="button" onClick={() => answer("1")} className="h-11 rounded-lg bg-ink px-4 text-white">
                    허용
                </button>
            </div>
        </div>
    );
};

export default CookieConsent;
