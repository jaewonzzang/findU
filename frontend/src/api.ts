// frontend/src/api.ts

import { CommuteResponse, University, TransportMode } from "./types/university";

// 미설정 시 상대 경로 → 같은 도메인(Vercel rewrite 프록시)으로 요청
const BASE_URL = import.meta.env.VITE_API_URL ?? "";

export async function fetchUniversities(): Promise<University[]> {
  const res = await fetch(`${BASE_URL}/api/universities`);
  if (!res.ok) {
    throw new Error("Failed to load universities");
  }
  return res.json();
}

// 비로그인 하루 검색 횟수를 다 썼을 때
export class LoginRequiredError extends Error {}

export interface Coords {
  lat: number;
  lng: number;
}

export async function fetchCommute(
  address: string,
  mode: TransportMode,
  maxMinutes: number | null,
  coords?: Coords
): Promise<CommuteResponse> {
  const res = await fetch(`${BASE_URL}/api/commute`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      address,
      transport_mode: mode,
      max_commute_minutes: maxMinutes,
      ...(coords && { lat: coords.lat, lng: coords.lng })
    })
  });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : null;
    if (body?.code === "login_required") throw new LoginRequiredError(detail ?? "로그인이 필요해요.");
    throw new Error(detail ?? "통학 시간 계산에 실패했어요. 잠시 후 다시 시도해 주세요.");
  }

  return res.json();
}

export interface AddressSuggestion {
  name: string;
  address: string;
  lat: number;
  lng: number;
  category: string;
}

export interface Station {
  name: string;
  lines: string[];
  lat: number;
  lng: number;
}

export async function fetchStations(): Promise<Station[]> {
  const res = await fetch(`${BASE_URL}/api/stations`);
  return res.ok ? res.json() : [];
}

export interface Neighborhood {
  id: string;
  name: string;
  lat: number;
  lng: number;
  duration_minutes: number;
  route_summary: string;
}

export async function fetchNeighborhoods(universityId: string): Promise<Neighborhood[]> {
  const res = await fetch(`${BASE_URL}/api/universities/${encodeURIComponent(universityId)}/neighborhoods`);
  return jsonOrThrow(res);
}

// 동네 id → 대략적인 월세(만 원). 계약이 적은 동네는 빠져 있다.
export async function fetchRents(universityId: string): Promise<Map<string, number>> {
  const res = await fetch(`${BASE_URL}/api/universities/${encodeURIComponent(universityId)}/rents`);
  const rents: { id: string; monthly: number }[] = await jsonOrThrow(res);
  return new Map(rents.map((r) => [r.id, r.monthly]));
}

// Kakao 주소·장소 검색 프록시. 실패하면 빈 배열로 조용히 — 자동완성이 검색 흐름을 막지 않게.
export async function fetchAutocomplete(query: string): Promise<AddressSuggestion[]> {
  try {
    const res = await fetch(`${BASE_URL}/api/autocomplete?query=${encodeURIComponent(query)}`);
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

export interface AuthUser {
  id: number;
  nickname: string;
  profile_image: string;
}

export const kakaoLoginUrl = `${BASE_URL}/api/auth/kakao/login`;

export async function fetchMe(): Promise<AuthUser | null> {
  const res = await fetch(`${BASE_URL}/api/auth/me`, {
    credentials: "include"
  });
  if (!res.ok) return null;
  return res.json();
}

export async function logoutRequest(): Promise<void> {
  const res = await fetch(`${BASE_URL}/api/auth/logout`, {
    method: "POST",
    credentials: "include"
  });
  await jsonOrThrow(res);
}

export interface SavedAddress {
  id: number;
  address: string;
  lat: number | null;
  lng: number | null;
}

async function jsonOrThrow(res: Response) {
  if (!res.ok) {
    const detail = await res
      .json()
      .then((body) => (typeof body?.detail === "string" ? body.detail : null))
      .catch(() => null);
    throw new Error(detail ?? "요청에 실패했어요. 잠시 후 다시 시도해 주세요.");
  }
  return res.status === 204 ? null : res.json();
}

export async function fetchSavedAddresses(): Promise<SavedAddress[]> {
  const res = await fetch(`${BASE_URL}/api/me/addresses`, { credentials: "include" });
  return jsonOrThrow(res);
}

export async function saveAddress(
  address: string,
  lat: number | null,
  lng: number | null
): Promise<SavedAddress> {
  const res = await fetch(`${BASE_URL}/api/me/addresses`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ address, lat, lng })
  });
  return jsonOrThrow(res);
}

export async function deleteSavedAddress(id: number): Promise<void> {
  const res = await fetch(`${BASE_URL}/api/me/addresses/${id}`, {
    method: "DELETE",
    credentials: "include"
  });
  await jsonOrThrow(res);
}

export async function fetchFavoriteUniversityIds(): Promise<string[]> {
  const res = await fetch(`${BASE_URL}/api/me/universities`, { credentials: "include" });
  return jsonOrThrow(res);
}

export async function setFavoriteUniversity(id: string, favorite: boolean): Promise<void> {
  const res = await fetch(`${BASE_URL}/api/me/universities/${encodeURIComponent(id)}`, {
    method: favorite ? "PUT" : "DELETE",
    credentials: "include"
  });
  await jsonOrThrow(res);
}
