// 학교까지 걸리는 시간으로 넓혀 가는 동네 목록. 자료는 backend/school_pages.py가 public/nearby에 적어 둔다.
import { UNIVERSITIES } from "../data/universities";

export interface NearbyPlace {
    id: string;
    name: string;
    lat: number;
    lng: number;
    minutes: number;
    route: string;
    rent: number; // 만 원. 빌라와 오피스텔
    perPyeong: number | null; // 전용면적 한 평 월세
    deals: number;
    villa: number | null; // 계약이 10건보다 적으면 없다
    villaDeals: number;
    officetel: number | null;
    officetelDeals: number;
    multi: number | null; // 다가구. 번지가 없어 동 전체로 본다
    box?: [number, number, number, number]; // 걸어 다닐 구획의 남서쪽과 북동쪽 끝 [위도, 경도, 위도, 경도]
    dongs: string[];
}

export interface Step {
    minutes: number; // 걸어서는 0, 시간으로 나눌 수 없으면 Infinity
    places: NearbyPlace[]; // 싼 순
}

// 월세로 볼지, 평당 월세로 볼지
export type Metric = "rent" | "perPyeong";

export const METRICS: Record<Metric, { tab: string; prefix: string }> = {
    rent: { tab: "월세", prefix: "월" },
    perPyeong: { tab: "평단가", prefix: "평당" },
};

export const priceOf = (place: NearbyPlace, metric: Metric) => (metric === "rent" ? place.rent : (place.perPyeong ?? 0));

const MINUTES = [15, 20, 25, 30, 35, 40];
const TOO_FEW = 3;

export const isWalk = (place: NearbyPlace) => place.route === "걸어서";

export const timeLabel = (place: NearbyPlace) => `${isWalk(place) ? "걸어서 " : ""}${place.minutes}분`;

export async function fetchNearby(schoolId: string): Promise<NearbyPlace[]> {
    if (!UNIVERSITIES.some((u) => u.id === schoolId)) return [];
    const res = await fetch(`/nearby/${schoolId}.json`);
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
}

// 법정동이 겹치는 역은 같은 계약을 나눠 봐서 월세가 비슷하다. 더 싼 쪽 하나만 남긴다.
function onePerDong(places: NearbyPlace[]): NearbyPlace[] {
    const seen = new Set<string>();
    return places.filter((p) => {
        if (p.dongs.some((d) => seen.has(d))) return false;
        p.dongs.forEach((d) => seen.add(d));
        return true;
    });
}

// 슬라이더 한 칸씩. 앞 칸과 달라지는 게 없으면 건너뛴다.
export function buildSteps(found: NearbyPlace[], metric: Metric): Step[] {
    const all = found
        .filter((p) => metric === "rent" || p.perPyeong !== null)
        .sort((a, b) => priceOf(a, metric) - priceOf(b, metric) || a.minutes - b.minutes);
    if (!all.length) return [];
    const steps: Step[] = [];
    const walkable = all.filter(isWalk);
    if (walkable.length) steps.push({ minutes: 0, places: walkable });
    let count = walkable.length;
    for (const minutes of MINUTES) {
        const reachable = all.filter((p) => isWalk(p) || p.minutes <= minutes);
        if (reachable.length === count) continue;
        count = reachable.length;
        const places = [...walkable, ...onePerDong(reachable.filter((p) => !isWalk(p)))];
        steps.push({ minutes, places: places.sort((a, b) => priceOf(a, metric) - priceOf(b, metric)) });
    }
    // 지하철이 먼 캠퍼스는 시간으로 나누지 않고 가까운 동네를 모두 보여준다.
    if (count < TOO_FEW) return [{ minutes: Infinity, places: all }];
    return steps;
}

export function stepTitle({ minutes }: Step): string {
    if (minutes === 0) return "걸어 다니면";
    return minutes === Infinity ? "가까운 동네는" : `대중교통 ${minutes}분이면`;
}

// 걸어 다닐 동네와 견준 한마디. 학교 앞에는 오피스텔이 많아 그냥 견주면 차이가 부풀려진다. 그래서 같은 종류끼리 견준다.
export function compareToWalking(place: NearbyPlace, all: NearbyPlace[]): string | null {
    if (isWalk(place)) return "학교까지 걸어 다닐 수 있어요.";
    const walkable = all.filter(isWalk);
    let total = 0;
    let weight = 0;
    for (const [price, deals] of [["villa", "villaDeals"], ["officetel", "officetelDeals"]] as const) {
        const near = walkable.filter((p) => p[price] !== null);
        if (place[price] === null || !near.length) continue;
        const nearDeals = near.reduce((sum, p) => sum + p[deals], 0);
        const average = near.reduce((sum, p) => sum + p[price]! * p[deals], 0) / nearDeals;
        total += (average - place[price]) * place[deals];
        weight += place[deals];
    }
    if (!weight) return null;
    const gap = Math.round(total / weight);
    if (gap === 0) return "걸어 다닐 동네와 월세가 비슷해요.";
    return `걸어 다닐 동네보다 월 ${Math.abs(gap)}만 원 ${gap > 0 ? "싸요" : "비싸요"}.`;
}
