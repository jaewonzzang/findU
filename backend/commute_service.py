# backend/commute_service.py

import asyncio
from typing import Awaitable, Callable, List, Optional, Tuple, Dict

import httpx

import commute_cache
from universities import UNIVERSITIES
from models import CommuteResult, TransportMode
from kakao_client import KakaoKeyMissingError, search_keyword
from naver_client import AddressNotFoundError, get_geocode, get_direction_duration


def fake_duration_minutes(address: str, university_name: str, mode: TransportMode) -> int:
    """
    Fallback for when API keys are missing or API fails.
    """
    base = len(address) + len(university_name)
    factor = 2 if mode == "transit" else 1
    minutes = base * factor
    return max(10, min(minutes, 90))


async def resolve_start(
    client: httpx.AsyncClient,
    address: str,
    lat: float | None,
    lng: float | None,
) -> Tuple[float, float] | None:
    """
    출발지 좌표를 구한다. 좌표가 함께 오면 그대로 쓰고, 없으면 주소를 지오코딩한다.

    Naver 지오코딩은 도로명/지번만 받아서 "합정역" 같은 장소 이름은 매칭되지 않는다.
    이때는 Kakao 키워드 검색의 첫 결과를 쓰고, 그것도 없으면 AddressNotFoundError를 그대로 올린다.
    """
    if lat is not None and lng is not None:
        return lat, lng

    try:
        return await get_geocode(client, address)
    except AddressNotFoundError:
        try:
            places = await search_keyword(address)
        except (KakaoKeyMissingError, httpx.HTTPError):
            places = []
        if not places:
            raise
        return places[0]["lat"], places[0]["lng"]


async def get_commute_results(
    address: str,
    transport_mode: TransportMode,
    max_commute_minutes: int | None = None,
    lat: float | None = None,
    lng: float | None = None,
    before_fetch: Callable[[], Awaitable[None]] | None = None,
) -> Tuple[List[CommuteResult], Dict | None]:
    use_real_api = False
    start_lat = start_lng = 0.0
    api_results: List[Optional[Tuple[int, str]]] = [None for _ in UNIVERSITIES]

    async with httpx.AsyncClient(timeout=15.0) as client:
        user_coords = await resolve_start(client, address, lat, lng)
        use_real_api = user_coords is not None

        if use_real_api:
            start_lat, start_lng = user_coords

            fetch_indices: List[int] = []
            for idx, uni in enumerate(UNIVERSITIES):
                cached = commute_cache.get(start_lat, start_lng, uni["id"], transport_mode)
                if cached is not None:
                    api_results[idx] = cached
                else:
                    fetch_indices.append(idx)

            if fetch_indices:
                # 여기서부터 비용이 든다. 전부 캐시에 있으면 부르지 않는다.
                if before_fetch:
                    await before_fetch()
                tasks = [
                    get_direction_duration(
                        client,
                        start_lat=start_lat,
                        start_lng=start_lng,
                        end_lat=UNIVERSITIES[idx]["lat"],
                        end_lng=UNIVERSITIES[idx]["lng"],
                        mode=transport_mode,
                    )
                    for idx in fetch_indices
                ]
                fetched = await asyncio.gather(*tasks)
                for idx, value in zip(fetch_indices, fetched):
                    api_results[idx] = value
                    if value is not None:
                        duration, summary = value
                        commute_cache.put(
                            start_lat, start_lng, UNIVERSITIES[idx]["id"], transport_mode, duration, summary
                        )

    results: List[CommuteResult] = []
    for idx, uni in enumerate(UNIVERSITIES):
        value = api_results[idx]
        if value is None:
            duration = fake_duration_minutes(address, uni["name"], transport_mode)
            summary = f"{transport_mode} 기준 약 {duration}분 (예상)"
            is_fallback = True
        else:
            duration, summary = value
            is_fallback = False

        if max_commute_minutes is not None and duration > max_commute_minutes:
            continue

        results.append(
            CommuteResult(
                university_id=uni["id"],
                university_name=uni["name"],
                university_address=uni["address"],
                duration_minutes=duration,
                transport_mode=transport_mode,
                route_summary=summary,
                is_fallback=is_fallback,
            )
        )

    results.sort(key=lambda r: r.duration_minutes)

    home_location = {"lat": start_lat, "lng": start_lng} if use_real_api else None
    return results, home_location
