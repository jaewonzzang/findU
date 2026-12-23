import React from "react";

const KakaoLoginButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
    <>
        <button
        type="button"
        onClick={onClick}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-kakao text-small font-medium text-ink"
    >
        {/* Kakao 심볼(말풍선) */}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M12 3C6.48 3 2 6.54 2 10.9c0 2.8 1.86 5.26 4.66 6.65-.2.75-.75 2.77-.86 3.2-.13.53.2.52.41.38.17-.11 2.72-1.85 3.82-2.6.63.09 1.29.14 1.97.14 5.52 0 10-3.54 10-7.77S17.52 3 12 3z" />
        </svg>
        카카오 로그인
    </button>
    <p className="mt-2 text-small">로그인 상태를 기억하려고 쿠키를 2주 동안 써요.</p>
    </>
);

export default KakaoLoginButton;
