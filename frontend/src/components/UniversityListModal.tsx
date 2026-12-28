import React, { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import UniversityList from "../pages/UniversityList";

const UniversityListModal: React.FC = () => {
    const navigate = useNavigate();

    useEffect(() => {
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === "Escape") navigate(-1);
        };
        window.addEventListener("keydown", handleEsc);
        return () => window.removeEventListener("keydown", handleEsc);
    }, [navigate]);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div
                className="fade absolute inset-0 bg-ink/40"
                onClick={() => navigate(-1)}
            />
            <div
                className="enter relative m-4 max-h-[80vh] w-full max-w-3xl overflow-y-auto rounded-[22px] bg-white"
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    type="button"
                    onClick={() => navigate(-1)}
                    className="absolute right-3 top-3 h-11 px-3 text-small text-sub hover:text-ink"
                >
                    닫기
                </button>
                <UniversityList />
            </div>
        </div>
    );
};

export default UniversityListModal;
