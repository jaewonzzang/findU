import React, { useState } from "react";
import type { LoginProvider } from "../api";
import type { CommuteResult } from "../types/university";
import { useAuth } from "../hooks/useAuth";
import { useFavorites } from "../hooks/useFavorites";
import { SCHOOL_PAGES, formatRent } from "../utils/pages";
import { fullUniversityName } from "../utils/universityName";
import LoginButtons from "./LoginButtons";
import RoundButton from "./RoundButton";

interface SchoolDetailProps {
    id: string;
    result: CommuteResult | null;
    expanded: boolean; // 시트를 위로 끌어 올렸다
    onClose: () => void;
    onShowPlaces: () => void;
    onLogin: (provider: LoginProvider) => void;
}

// 휴대폰에서 학교를 골랐을 때 시트에 나온다.
const SchoolDetail: React.FC<SchoolDetailProps> = ({ id, result, expanded, onClose, onShowPlaces, onLogin }) => {
    const { user } = useAuth();
    const { favoriteIds, toggle } = useFavorites();
    const [askLogin, setAskLogin] = useState(false);
    const school = SCHOOL_PAGES.find((s) => s.id === id);
    if (!school) return null;

    const walkable = school.places.filter((p) => p.route === "걸어서");
    const onFoot = walkable.length > 1 && !expanded;
    const places = expanded ? school.places : (onFoot ? walkable : school.places).slice(0, 3);
    const saved = favoriteIds.has(id);

    return (
        <section aria-label="고른 학교" className="enter px-5 pb-6">
            <div className="-mx-5 flex items-center pl-5 pr-3.5">
                <h1 className="min-w-0 flex-1 text-place font-bold tracking-[-0.02em]">{fullUniversityName(id, school.name)}</h1>
                <RoundButton
                    icon="heart"
                    label="관심 대학"
                    filled={saved}
                    aria-pressed={saved}
                    onClick={() => (user ? toggle(id) : setAskLogin((v) => !v))}
                />
                <RoundButton icon="close" label="닫기" onClick={onClose} />
            </div>
            {/* 통학 시간은 지도 핀에 크게 적혀 있어서 화면을 못 보는 사람에게만 읽어 준다 */}
            {result && (
                <p className="sr-only">
                    통학 {result.duration_minutes}분, {result.route_summary}
                </p>
            )}
            {askLogin && !user && (
                <div className="enter mt-3">
                    <p className="mb-3">로그인하면 관심 대학을 저장할 수 있어요.</p>
                    <LoginButtons onLogin={onLogin} />
                </div>
            )}
            <h2 className="mb-1 mt-6 text-[20px] font-bold tracking-[-0.01em]">{onFoot ? "걸어 다닐 동네 월세" : "가까운 동네 월세"}</h2>
            <ul>
                {places.map((p) => (
                    <li key={p.name} className="fade flex h-14 items-center justify-between gap-3 border-b border-line text-title">
                        <span className="min-w-0 truncate">{p.name}</span>
                        <span className="shrink-0 font-semibold tabular-nums">{p.rent ? `${formatRent(p.rent)}만 원` : "계약 적음"}</span>
                    </li>
                ))}
            </ul>
            <button type="button" onClick={onShowPlaces} className="h-[52px] text-title font-semibold transition-opacity active:opacity-50">
                {expanded ? "지도에서 보기" : "더 많은 동네 보기"}
            </button>
        </section>
    );
};

export default SchoolDetail;
