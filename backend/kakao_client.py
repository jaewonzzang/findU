# backend/kakao_client.py
import asyncio
import logging
import os
from typing import List, Dict

import httpx
from dotenv import load_dotenv

from http_client import http_client

load_dotenv()

logger = logging.getLogger("uvicorn.error")

KAKAO_REST_API_KEY = os.getenv("KAKAO_REST_API_KEY")

KAKAO_KEYWORD_URL = "https://dapi.kakao.com/v2/local/search/keyword.json"
KAKAO_ADDRESS_URL = "https://dapi.kakao.com/v2/local/search/address.json"
KAKAO_REGION_URL = "https://dapi.kakao.com/v2/local/geo/coord2regioncode.json"


class KakaoKeyMissingError(RuntimeError):
    """KAKAO_REST_API_KEY 환경변수가 설정되지 않았을 때."""


async def _search(url: str, query: str, size: int) -> List[Dict]:
    return await _get(url, {"query": query, "size": size})


async def _get(url: str, params: Dict) -> List[Dict]:
    """
    Raises:
        KakaoKeyMissingError: API 키 미설정.
        httpx.HTTPStatusError: Kakao가 4xx/5xx 응답.
        httpx.RequestError: 네트워크/타임아웃.
    """
    if not KAKAO_REST_API_KEY:
        logger.error("KAKAO_REST_API_KEY not configured")
        raise KakaoKeyMissingError("KAKAO_REST_API_KEY not configured")

    response = await http_client().get(
        url,
        headers={"Authorization": f"KakaoAK {KAKAO_REST_API_KEY}"},
        params=params,
        timeout=3.0,
    )
    if response.status_code != 200:
        logger.error(f"Kakao search failed: {response.status_code} {response.text[:200]}")
    response.raise_for_status()
    return response.json().get("documents") or []


async def search_keyword(query: str) -> List[Dict]:
    """장소 이름으로 찾는다. 최대 5개의 {name, address, lat, lng, category}."""
    return [
        {
            "name": doc.get("place_name", ""),
            "address": doc.get("road_address_name") or doc.get("address_name", ""),
            # Kakao 좌표 규약: x = 경도(lng), y = 위도(lat)
            "lat": float(doc["y"]),
            "lng": float(doc["x"]),
            # "교통,수송 > 지하철 > 수도권2호선"에서 마지막 것만 쓴다.
            "category": (doc.get("category_name") or "").split(" > ")[-1].strip(),
        }
        for doc in await _search(KAKAO_KEYWORD_URL, query, 5)
    ]


async def search_address(query: str) -> List[Dict]:
    """동 이름이나 도로명·지번 주소로 찾는다. 최대 3개, 모양은 search_keyword와 같다."""
    return [
        {
            "name": doc.get("address_name", ""),
            "address": "",
            "lat": float(doc["y"]),
            "lng": float(doc["x"]),
            "category": "주소",
        }
        for doc in await _search(KAKAO_ADDRESS_URL, query, 3)
    ]


async def regions_at(lat: float, lng: float) -> List[tuple]:
    """좌표가 속한 법정동의 (시군구 코드 5자리, 이름). 읍면은 "초월읍 쌍동리"처럼 리까지 적는다."""
    return [
        (doc["code"][:5], f"{doc['region_3depth_name']} {doc.get('region_4depth_name') or ''}".strip())
        for doc in await _get(KAKAO_REGION_URL, {"x": lng, "y": lat})
        if doc.get("region_type") == "B"
    ]


async def suggest(query: str) -> List[Dict]:
    """자동완성 후보. 주소를 먼저, 장소를 뒤에 둔다. 한쪽이 실패해도 나머지는 보여준다."""
    found = await asyncio.gather(search_address(query), search_keyword(query), return_exceptions=True)
    if all(isinstance(r, Exception) for r in found):
        raise found[1]
    return [place for r in found if not isinstance(r, Exception) for place in r]
