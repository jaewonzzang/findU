import type { AddressSuggestion, Station } from "../api";

const MAX_STATIONS = 3;
const MAX_SUGGESTIONS = 6;

// "잠실 역", "잠실역", "잠실"을 같은 말로 본다. "역"만 친 건 그대로 둔다.
const bare = (s: string) => s.replace(/\s/g, "").replace(/(.)역$/, "$1");

function toSuggestion(s: Station): AddressSuggestion {
    return { name: s.name, address: s.lines.join(", "), lat: s.lat, lng: s.lng, category: "역" };
}

export function matchStations(stations: Station[], query: string): AddressSuggestion[] {
    const q = bare(query);
    if (!q) return [];
    // 자모로 풀어 비교하면 "잠시"까지만 쳐도 "잠실"이 걸려서, 한글을 조합하는 동안 목록이 깜빡이지 않는다.
    const jamo = q.normalize("NFD");
    const rank = (s: Station) => {
        const name = bare(s.name);
        return name === q ? 0 : name.startsWith(q) ? 1 : 2;
    };
    return stations
        .filter((s) => bare(s.name).normalize("NFD").startsWith(jamo))
        .sort((a, b) => rank(a) - rank(b) || b.lines.length - a.lines.length || a.name.length - b.name.length)
        .slice(0, MAX_STATIONS)
        .map(toSuggestion);
}

// 역 이름을 그대로 친 경우. 이름이 같은 역이 여러 곳이면 고르게 둔다.
export function exactStation(stations: Station[], query: string): AddressSuggestion | null {
    const found = stations.filter((s) => bare(s.name) === bare(query));
    return found.length === 1 ? toSuggestion(found[0]) : null;
}

// 역을 먼저, 그 뒤에 주소와 장소. 이미 보인 역("잠실역 2호선")은 다시 넣지 않는다.
export function mergeSuggestions(stations: AddressSuggestion[], places: AddressSuggestion[]): AddressSuggestion[] {
    const shown = new Set(stations.map((s) => s.name));
    const isShownStation = (p: AddressSuggestion) => /(호선|선)$/.test(p.category) && shown.has(p.name.split(" ")[0]);
    return [...stations, ...places.filter((p) => !isShownStation(p))].slice(0, MAX_SUGGESTIONS);
}
