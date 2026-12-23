import type { AddressSuggestion } from "../api";
import { UNIVERSITIES } from "../data/universities";
import { fullUniversityName } from "./universityName";

export interface School extends AddressSuggestion {
    id: string;
}

export const SCHOOLS: School[] = UNIVERSITIES.map((u) => ({
    id: u.id,
    name: fullUniversityName(u.id, u.name),
    address: "",
    lat: u.latitude,
    lng: u.longitude,
    category: "대학",
})).sort((a, b) => a.name.localeCompare(b.name, "ko"));

// "연대", "이대", "외대"처럼 줄여 불러도 찾는다. 글자가 순서대로 들어 있으면 된다.
function hasInOrder(name: string, query: string): boolean {
    let from = 0;
    for (const letter of query) {
        const at = name.indexOf(letter, from);
        if (at < 0) return false;
        from = at + 1;
    }
    return true;
}

export function matchSchools(query: string): School[] {
    const q = query.replace(/\s/g, "");
    if (!q) return SCHOOLS;
    // 자모로 풀어 비교해야 "서가"까지 쳤을 때 "서강"이 사라지지 않는다.
    const jamo = q.normalize("NFD");
    const names = SCHOOLS.map((s) => ({ school: s, name: s.name.replace(/\s/g, "") }));
    const starts = names.filter((n) => n.name.normalize("NFD").startsWith(jamo));
    const others = names.filter((n) => !starts.includes(n) && hasInOrder(n.name, q));
    // 줄임말은 첫 글자부터 맞는 학교가 먼저다. ("이대" → 이화여대)
    others.sort((a, b) => Number(b.name[0] === q[0]) - Number(a.name[0] === q[0]));
    return [...starts, ...others].map((n) => n.school);
}
