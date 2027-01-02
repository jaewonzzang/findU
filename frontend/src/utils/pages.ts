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
    short: string; // 사람들이 검색할 때 쓰는 이름
    inSeoul: boolean;
    places: Place[];
    from: number; // 지도에서 학교를 고르면 처음 나오는 가장 싼 월세 (만 원)
    average: number; // 동네 월세 평균 (만 원)
    low: number;
    high: number;
}

// "서강대학교"보다 "서강대"로, 캠퍼스는 "연세대 송도"처럼 검색한다. (구글 자동완성, 2026-12)
const SEARCH_NAMES: Record<string, string> = {
    chungang_davinci: "중앙대 안성",
    hanyang_erica: "한양대 에리카",
    hufs_global: "한국외대 글로벌캠",
    kyunghee_international: "경희대 국제캠",
    myongji_natural: "명지대 자연캠",
    skku_science: "성균관대 자과캠",
    yonsei_international: "연세대 송도",
};
const NICKNAMES: Record<string, string> = { konkuk: "건대", ewha: "이대", hongik: "홍대", sookmyung: "숙대" };

const PLACES = data.schools as Record<string, Place[]>;

const mean = (values: number[]) => Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;

// 53.7, 60.0처럼 늘 소수점 첫째 자리까지 적는다.
export const formatRent = (rent: number) => rent.toFixed(1);

export const schoolPath = (id: string) => `/schools/${id.replace(/_/g, "-")}`;

export const SCHOOL_PAGES: SchoolPageData[] = UNIVERSITIES.map((u) => {
    const name = fullUniversityName(u.id, u.name);
    const places = PLACES[u.id];
    const rents = places.flatMap((p) => p.rent ?? []);
    return {
        id: u.id,
        path: schoolPath(u.id),
        // "경희대학교 국제"는 문장 속에서 어색해서 캠퍼스까지 적는다.
        name: name === u.name ? name : `${u.name} ${u.campus}`,
        short: SEARCH_NAMES[u.id] ?? shortUniversityName(u.id, u.name),
        inSeoul: u.address.startsWith("서울"),
        places,
        from: (data.from as Record<string, number>)[u.id],
        average: mean(rents),
        low: Math.min(...rents),
        high: Math.max(...rents),
    };
});

export const findSchoolPage = (path: string) => SCHOOL_PAGES.find((s) => s.path === path.replace(/\/$/, ""));

// 월세가 비싼 학교부터. 서울과 경기·인천은 시세가 달라 따로 견준다.
export const rankSchools = (inSeoul: boolean) =>
    SCHOOL_PAGES.filter((s) => s.inSeoul === inSeoul).sort((a, b) => b.average - a.average);
export const regionAverage = (inSeoul: boolean) => mean(rankSchools(inSeoul).map((s) => s.average));

export const rentRange = ({ low, high }: SchoolPageData) =>
    low === high ? `${formatRent(low)}만 원` : `${formatRent(low)}~${formatRent(high)}만 원`;

// ["202609", "202610", "202611"] → "2026년 9월부터 11월까지"
export function monthsLabel(): string {
    const [first, last] = [data.months[0], data.months[data.months.length - 1]];
    const year = (m: string) => `${m.slice(0, 4)}년 `;
    const month = (m: string) => `${Number(m.slice(4))}월`;
    return `${year(first)}${month(first)}부터 ${year(first) === year(last) ? "" : year(last)}${month(last)}까지`;
}

// 월세를 본 기간을 짧게 적는다.
export const dealMonths = () => (data.months.length === 12 ? "지난 1년" : `최근 ${data.months.length}달`);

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
    title: "findU · 대학 근처 자취방, 실제로 계약된 월세",
    description: "학교를 고르면 근처 동네 월세를 싼 순으로 보여줘요. 호가가 아니라 국토교통부에 신고된 실제 계약이에요. 서울·수도권 대학 38곳.",
};
const COMMUTE: PageMeta = {
    path: "/commute",
    title: "집에서 가까운 대학 찾기, 통학 시간 비교 | findU",
    description: "집 주소나 가까운 역을 넣으면 서울·수도권 대학 38곳까지 걸리는 시간을 가까운 순으로 보여줘요.",
};

function schoolMeta(school: SchoolPageData): PageMeta {
    const { id, path, name, short, places } = school;
    const nickname = NICKNAMES[id] ? `(${NICKNAMES[id]})` : "";
    const rents = places.flatMap((p) => (p.rent ? [`${p.name} ${formatRent(p.rent)}만 원`] : [])).slice(0, 3);
    return {
        path,
        title: `${short}${nickname} 자취방 월세 시세, 근처 동네 비교 | findU`,
        description: `${name} 근처 원룸·오피스텔 월세는 ${rents.join(", ")} 정도예요. 실거래가로 본 동네별 월세와 학교까지 걸리는 시간을 비교해 보세요.`,
    };
}

export const PAGE_METAS: PageMeta[] = [
    HOME,
    COMMUTE,
    ...SCHOOL_PAGES.map(schoolMeta),
    {
        path: "/rents",
        title: "서울 대학가 월세 순위와 평균, 대학 38곳 비교 | findU",
        description: `서울 대학가 자취방 월세는 평균 ${formatRent(regionAverage(true))}만 원 정도예요. 가장 비싼 곳은 ${rankSchools(true)[0].short} 근처예요. 실거래가로 본 대학별 월세를 비교해 보세요.`,
    },
    {
        path: "/universities",
        title: "대학 목록 | findU",
        description: "학교를 고르면 근처 동네 월세와 통학 시간을 볼 수 있어요. 서울·수도권 대학 38곳이 있어요.",
    },
    {
        path: "/about",
        title: "소개 | findU",
        description: "findU가 학교 근처 월세와 통학 시간을 어떻게 구하는지 알려줘요.",
    },
    { path: "/privacy", title: "개인정보처리방침 | findU", description: "findU 개인정보처리방침" },
];

export const pageTitle = (path: string) =>
    (PAGE_METAS.find((m) => m.path === (path.replace(/\/$/, "") || "/")) ?? HOME).title;
