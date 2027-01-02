// 학교까지 걸리는 시간으로 넓혀 가는 동네 목록. 자료는 backend/school_pages.py가 public/nearby에 적어 둔다.
import { UNIVERSITIES } from "../data/universities";

export interface NearbyPlace {
    id: string;
    name: string;
    lat: number;
    lng: number;
    minutes: number;
    route: string;
    rent: number; // 만 원
    perPyeong: number | null; // 전용면적 한 평 월세. 빌라와 오피스텔 계약이 적은 동네는 없다
    deals: number;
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
        steps.push({ minutes, places: onePerDong(reachable) });
    }
    // 지하철이 먼 캠퍼스는 시간으로 나누지 않고 가까운 동네를 모두 보여준다.
    if (count < TOO_FEW) return [{ minutes: Infinity, places: all }];
    return steps;
}

export function stepTitle({ minutes }: Step): string {
    if (minutes === 0) return "걸어 다니면";
    return minutes === Infinity ? "가까운 동네는" : `대중교통 ${minutes}분이면`;
}

// 걸어 다닐 동네 평균과 견준 한마디. 걸어 다닐 동네가 없으면 견줄 것이 없다.
export function compareToWalking(place: NearbyPlace, all: NearbyPlace[], metric: Metric): string | null {
    if (isWalk(place)) return "학교까지 걸어 다닐 수 있어요.";
    const prices = all.filter((p) => isWalk(p) && priceOf(p, metric)).map((p) => priceOf(p, metric));
    if (!prices.length) return null;
    // 평당 값은 작아서 소수점까지 견준다.
    const digits = metric === "rent" ? 0 : 1;
    const gap = prices.reduce((sum, p) => sum + p, 0) / prices.length - priceOf(place, metric);
    const shown = Math.abs(gap).toFixed(digits);
    if (Number(shown) === 0) return "걸어 다닐 동네와 비슷해요.";
    return `걸어 다닐 동네보다 ${METRICS[metric].prefix} ${shown}만 원 ${gap > 0 ? "싸요" : "비싸요"}.`;
}
