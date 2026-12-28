import React from "react";
import { Link } from "react-router-dom";
import { UNIVERSITIES } from "../data/universities";
import { useAuth } from "../hooks/useAuth";
import { useFavorites } from "../hooks/useFavorites";
import { schoolPath } from "../utils/pages";

const UniversityList: React.FC = () => {
    const { user } = useAuth();
    const { favoriteIds, toggle } = useFavorites();

    return (
        <div className="mx-auto max-w-3xl px-5 py-8">
            <h1 className="mb-4 text-display font-semibold">대학 목록</h1>

            <ul className="border-t border-line">
                {UNIVERSITIES.map((uni) => {
                    const isFavorite = favoriteIds.has(uni.id);
                    return (
                        <li key={uni.id} className="flex items-center justify-between gap-4 border-b border-line py-3">
                            <div className="min-w-0">
                                <h2>
                                    <Link to={schoolPath(uni.id)} className="font-medium hover:underline">
                                        {uni.name}
                                    </Link>
                                    {uni.campus !== "본교" && (
                                        <span className="ml-1.5 text-small text-sub">
                                            {uni.campus.replace("캠퍼스", "")}
                                        </span>
                                    )}
                                </h2>
                                <p className="text-small text-sub">{uni.address}</p>
                            </div>
                            {user && (
                                <button
                                    type="button"
                                    aria-label={isFavorite ? `${uni.name} 관심 대학에서 삭제` : `${uni.name} 관심 대학에 추가`}
                                    aria-pressed={isFavorite}
                                    onClick={() => toggle(uni.id)}
                                    className={`flex h-11 w-11 shrink-0 items-center justify-center text-title ${
                                        isFavorite ? "text-accent" : "text-sub hover:text-ink"
                                    }`}
                                >
                                    {isFavorite ? "♥" : "♡"}
                                </button>
                            )}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
};

export default UniversityList;
