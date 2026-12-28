import data from "../data/schoolPages.json";
import { UNIVERSITIES } from "../data/universities";
import { fullUniversityName, shortUniversityName } from "./universityName";

export const SITE = "https://findu.page";

export interface Place {
    name: string;
    dongs: string[];
    minutes: number;
    route: string;
    rent: number | null; // 만 원
    deals: number | null;
}

export interface SchoolPageData {
    id: string;
    path: string;
    name: string;
    short: string;
    places: Place[];
}

const PLACES = data.schools as Record<string, Place[]>;

export const schoolPath = (id: string) => `/schools/${id.replace(/_/g, "-")}`;

export const SCHOOL_PAGES: SchoolPageData[] = UNIVERSITIES.map((u) => {
    const name = fullUniversityName(u.id, u.name);
    return {
        id: u.id,
        path: schoolPath(u.id),
        // "경희대학교 국제"는 문장 속에서 어색해서 캠퍼스까지 적는다.
        name: name === u.name ? name : `${u.name} ${u.campus}`,
        short: shortUniversityName(u.id, u.name),
        places: PLACES[u.id],
    };
});

export const findSchoolPage = (path: string) => SCHOOL_PAGES.find((s) => s.path === path.replace(/\/$/, ""));

// ["202609", "202610", "202611"] → "2026년 9월부터 11월까지"
export function monthsLabel(): string {
    const [first, last] = [data.months[0], data.months[data.months.length - 1]];
    const year = (m: string) => `${m.slice(0, 4)}년 `;
    const month = (m: string) => `${Number(m.slice(4))}월`;
    return `${year(first)}${month(first)}부터 ${year(first) === year(last) ? "" : year(last)}${month(last)}까지`;
}

// 순서만 정하면 되므로 위도와 경도 차이로 어림한다.
export function nearbySchools(id: string, count: number): SchoolPageData[] {
    const from = UNIVERSITIES.find((u) => u.id === id)!;
    const gap = (u: (typeof UNIVERSITIES)[number]) =>
        Math.hypot(u.latitude - from.latitude, (u.longitude - from.longitude) * 0.8);
    return UNIVERSITIES.filter((u) => u.id !== id)
        .sort((a, b) => gap(a) - gap(b))
        .slice(0, count)
        .map((u) => SCHOOL_PAGES.find((s) => s.id === u.id)!);
}

export interface PageMeta {
    path: string;
    title: string;
    description: string;
}

const HOME: PageMeta = {
    path: "/",
    title: "findU · 집에서 가까운 대학, 대학에서 가까운 동네",
    description: "우리 집에서 서울·수도권 대학 38곳까지 통학 시간과, 학교 근처 동네 월세를 알려줘요.",
};

function schoolMeta({ path, name, short, places }: SchoolPageData): PageMeta {
    const rents = places.filter((p) => p.rent).slice(0, 3);
    return {
        path,
        title: `${name} 자취 월세와 통학 시간, 동네별 비교 | findU`,
        description: `${short} 근처 월세는 ${rents.map((p) => `${p.name} ${p.rent}만 원`).join(", ")} 정도예요. 동네마다 학교까지 걸리는 시간도 같이 볼 수 있어요.`,
    };
}

export const PAGE_METAS: PageMeta[] = [
    HOME,
    ...SCHOOL_PAGES.map(schoolMeta),
    {
        path: "/universities",
        title: "대학 목록 | findU",
        description: "학교를 고르면 근처 동네 월세와 통학 시간을 볼 수 있어요. 서울·수도권 대학 38곳이 있어요.",
    },
    {
        path: "/about",
        title: "소개 | findU",
        description: "findU가 통학 시간과 학교 근처 월세를 어떻게 구하는지 알려줘요.",
    },
    { path: "/privacy", title: "개인정보처리방침 | findU", description: "findU 개인정보처리방침" },
];

export const pageTitle = (path: string) =>
    (PAGE_METAS.find((m) => m.path === (path.replace(/\/$/, "") || "/")) ?? HOME).title;
