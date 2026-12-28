import React from "react";

const PATHS = {
    search: "M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM16 16l4.5 4.5",
    close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
    back: "M14.5 5.5 8 12l6.5 6.5",
    menu: "M5 9h14M5 15h14",
    heart: "M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.3 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z",
};

const Icon: React.FC<{ name: keyof typeof PATHS; size?: number; filled?: boolean }> = ({ name, size = 20, filled }) => (
    <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className="shrink-0"
    >
        <path d={PATHS[name]} />
    </svg>
);

export default Icon;
