import { useSyncExternalStore } from "react";

const query = () => window.matchMedia("(max-width: 767px)");

export const isMobile = () => query().matches;

export const useMobile = () =>
    useSyncExternalStore(
        (notify) => {
            const media = query();
            media.addEventListener("change", notify);
            return () => media.removeEventListener("change", notify);
        },
        isMobile,
        () => false
    );
