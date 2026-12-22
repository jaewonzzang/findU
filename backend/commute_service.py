# backend/commute_service.py

from typing import Awaitable, Callable, Dict, List, Tuple

import httpx

from kakao_client import KakaoKeyMissingError, search_keyword
from models import CommuteResult, TransportMode
from naver_client import AddressNotFoundError, get_geocode
from transit.table import commutes_from
from universities import UNIVERSITIES


class GeocodingUnavailableError(Exception):
    """주소를 좌표로 바꾸는 외부 API를 쓸 수 없는 경우."""


async def resolve_start(address: str, lat: float | None, lng: float | None) -> Tuple[float, float]:
    """
    출발지 좌표를 구한다. 좌표가 함께 오면 그대로 쓰고, 없으면 주소를 지오코딩한다.

    Naver 지오코딩은 도로명/지번만 받아서 "합정역" 같은 장소 이름은 매칭되지 않는다.
    이때는 Kakao 키워드 검색의 첫 결과를 쓰고, 그것도 없으면 AddressNotFoundError를 올린다.
    """
    if lat is not None and lng is not None:
        return lat, lng

    not_found: AddressNotFoundError | None = None
    async with httpx.AsyncClient(timeout=15.0) as client:
        try:
            coords = await get_geocode(client, address)
            if coords is not None:
                return coords
        except AddressNotFoundError as e:
            not_found = e

    try:
        places = await search_keyword(address)
    except (KakaoKeyMissingError, httpx.HTTPError):
        places = []
    if places:
        return places[0]["lat"], places[0]["lng"]
    raise not_found or GeocodingUnavailableError(address)


async def get_commute_results(
    address: str,
    transport_mode: TransportMode,
    max_commute_minutes: int | None = None,
    lat: float | None = None,
    lng: float | None = None,
    before_compute: Callable[[], Awaitable[None]] | None = None,
) -> Tuple[List[CommuteResult], Dict]:
    start_lat, start_lng = await resolve_start(address, lat, lng)
    # 주소를 못 찾은 검색은 횟수에 넣지 않는다.
    if before_compute:
        await before_compute()

    commutes = commutes_from(start_lat, start_lng)
    results = [
        CommuteResult(
            university_id=uni["id"],
            university_name=uni["name"],
            university_address=uni["address"],
            duration_minutes=commutes[uni["id"]].minutes,
            transport_mode=transport_mode,
            route_summary=commutes[uni["id"]].summary,
        )
        for uni in UNIVERSITIES
        if max_commute_minutes is None or commutes[uni["id"]].minutes <= max_commute_minutes
    ]
    results.sort(key=lambda r: r.duration_minutes)
    return results, {"lat": start_lat, "lng": start_lng}
