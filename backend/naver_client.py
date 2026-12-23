# backend/naver_client.py
import logging
import os
import httpx
from typing import Optional, Tuple
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("uvicorn.error")

NAVER_CLIENT_ID = os.getenv("NAVER_CLIENT_ID")
NAVER_CLIENT_SECRET = os.getenv("NAVER_CLIENT_SECRET")


class AddressNotFoundError(Exception):
    """Geocoding API가 정상 응답했지만 매칭되는 주소가 없는 경우."""


async def get_geocode(client: httpx.AsyncClient, address: str) -> Optional[Tuple[float, float]]:
    """
    주소를 입력받아 (lat, lng) 튜플을 반환.

    - None: API를 쓸 수 없는 경우(키 누락, HTTP/네트워크 오류) → 호출부가 다른 방법을 찾는다.
    - AddressNotFoundError: API는 정상 응답했지만 주소 매칭 결과가 0건 → 사용자 입력 오류.
    """
    if not NAVER_CLIENT_ID or not NAVER_CLIENT_SECRET:
        logger.error(
            f"Naver API keys missing. ID set: {bool(NAVER_CLIENT_ID)}, Secret set: {bool(NAVER_CLIENT_SECRET)}"
        )
        return None

    url = "https://maps.apigw.ntruss.com/map-geocode/v2/geocode"
    headers = {
        "X-NCP-APIGW-API-KEY-ID": NAVER_CLIENT_ID,
        "X-NCP-APIGW-API-KEY": NAVER_CLIENT_SECRET,
    }
    params = {"query": address}

    try:
        response = await client.get(url, headers=headers, params=params)
        logger.info(f"Geocoding response status: {response.status_code}")
        if response.status_code != 200:
            logger.error(f"Geocoding failed: {response.status_code} {response.text[:200]}")
        response.raise_for_status()
        data = response.json()
    except Exception as e:
        # 오류 문구에도 주소가 들어 있어 종류만 남긴다.
        logger.error(f"Geocoding error: {type(e).__name__}")
        return None

    if data.get("addresses"):
        first_result = data["addresses"][0]
        return float(first_result["y"]), float(first_result["x"])
    raise AddressNotFoundError(address)
