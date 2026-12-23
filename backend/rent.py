# backend/rent.py
"""
국토교통부 연립다세대 전월세 실거래가로 역 근처 월세 시세를 어림한다.

자료에는 좌표가 없고 법정동까지만 나온다. 그래서 역과 그 주변 네 점이 속한 법정동을 구하고,
그 동들의 최근 계약을 모은다. 실거래 신고라서 부르는 값이 아니라 실제로 계약한 금액이다.
"""

import asyncio
import logging
import math
import os
import statistics
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from urllib.parse import unquote

import httpx

from http_client import http_client
from kakao_client import KakaoKeyMissingError, regions_at

logger = logging.getLogger("uvicorn.error")

RENT_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcRHRent/getRTMSDataSvcRHRent"
PAGE_SIZE = 1000
MONTHS = 3
ROOM_MAX_M2 = 40  # 혼자 사는 집으로 볼 크기
DEPOSIT_MAX = 2000  # 만 원
MIN_DEALS = 10
AROUND_M = 400

_KST = timezone(timedelta(hours=9))
_deals: dict[tuple[str, str], list["Deal"]] = {}  # (시군구, 계약월) → 계약. 지난달까지만 받으므로 다시 받지 않는다.
_dongs: dict[tuple[float, float], set[tuple[str, str]]] = {}
_limit = asyncio.Semaphore(5)


class RentUnavailableError(Exception):
    """월세 자료를 받을 수 없는 경우. 인증키가 섞이지 않게 이유만 담는다."""


@dataclass(frozen=True)
class Deal:
    dong: str
    area_m2: float
    deposit: int  # 만 원
    monthly: int  # 만 원


def rent_key() -> str:
    # 포털은 인코딩한 키와 원래 키를 함께 준다. 어느 쪽을 넣어도 되게 원래 키로 맞춘다.
    return unquote(os.getenv("DATA_GO_KR_KEY", "").strip())


def recent_months(today: datetime | None = None) -> list[str]:
    """이번 달은 신고가 덜 들어왔으니 지난달부터 센다."""
    now = today or datetime.now(_KST)
    count = now.year * 12 + now.month - 1
    return [f"{m // 12}{m % 12 + 1:02d}" for m in range(count - MONTHS, count)]


def _number(text: str | None) -> float:
    return float((text or "0").replace(",", "").strip() or 0)


def parse_deals(body: str) -> tuple[list[Deal], int]:
    try:
        root = ET.fromstring(body)
    except ET.ParseError:
        raise RentUnavailableError("응답이 XML이 아님")
    code = root.findtext(".//resultCode")
    if code is None or code.strip("0") != "":
        reason = root.findtext(".//returnAuthMsg") or root.findtext(".//resultMsg") or root.findtext(".//errMsg")
        raise RentUnavailableError(reason or "알 수 없는 응답")
    deals = [
        Deal(
            dong=(item.findtext("umdNm") or "").strip(),
            area_m2=_number(item.findtext("excluUseAr")),
            deposit=int(_number(item.findtext("deposit"))),
            monthly=int(_number(item.findtext("monthlyRent"))),
        )
        for item in root.iter("item")
    ]
    return deals, int(root.findtext(".//totalCount") or 0)


async def _get(params: dict) -> httpx.Response:
    # 가끔 20초 넘게 답이 없는데, 다시 물으면 바로 오는 때가 많다.
    for last in (False, True):
        try:
            async with _limit:
                return await http_client().get(RENT_URL, params=params, timeout=20.0)
        except httpx.HTTPError as e:
            if last or not isinstance(e, httpx.TransportError):
                # httpx 오류 문구에는 인증키가 든 주소가 들어갈 수 있어 종류만 남긴다.
                raise RentUnavailableError(type(e).__name__) from None


async def deals_in(district: str, month: str) -> list[Deal]:
    if (district, month) in _deals:
        return _deals[(district, month)]
    if not rent_key():
        raise RentUnavailableError("DATA_GO_KR_KEY가 없음")
    found: list[Deal] = []
    page = 1
    while True:
        params = {
            "serviceKey": rent_key(),
            "LAWD_CD": district,
            "DEAL_YMD": month,
            "numOfRows": PAGE_SIZE,
            "pageNo": page,
        }
        res = await _get(params)
        if res.status_code != 200:
            raise RentUnavailableError(f"HTTP {res.status_code}")
        deals, total = parse_deals(res.text)
        found += deals
        if not deals or len(found) >= total:
            break
        page += 1
    # 시세에 쓰는 계약만 들고 있는다.
    _deals[(district, month)] = [d for d in found if is_room(d)]
    return _deals[(district, month)]


async def dongs_around(lat: float, lng: float) -> set[tuple[str, str]]:
    """역 앞과 동서남북으로 조금 떨어진 곳의 (시군구 코드, 법정동 이름)."""
    if (lat, lng) in _dongs:
        return _dongs[(lat, lng)]
    dlat = AROUND_M / 111_320
    dlng = dlat / math.cos(math.radians(lat))
    points = [(lat, lng), (lat + dlat, lng), (lat - dlat, lng), (lat, lng + dlng), (lat, lng - dlng)]
    found = await asyncio.gather(*(regions_at(*p) for p in points))
    _dongs[(lat, lng)] = {region for regions in found for region in regions}
    return _dongs[(lat, lng)]


def is_room(deal: Deal) -> bool:
    return deal.monthly > 0 and 0 < deal.area_m2 <= ROOM_MAX_M2 and deal.deposit <= DEPOSIT_MAX


def typical_rent(deals: list[Deal]) -> dict | None:
    """동네의 대략적인 월세(만 원). 계약이 적으면 몇 건에 휘둘리므로 알려주지 않는다.

    보증금이 크면 월세가 작아 그냥 섞으면 싸 보인다. 그래서 보증금이 작은 계약만 본다.
    """
    rents = [d.monthly for d in deals if is_room(d)]
    if len(rents) < MIN_DEALS:
        return None
    # 만 원 단위까지 맞는 값처럼 보이지 않게 5만 원 단위로 끊는다.
    return {"monthly": 5 * round(statistics.median(rents) / 5), "count": len(rents)}


async def rent_around(lat: float, lng: float) -> dict | None:
    dongs = await dongs_around(lat, lng)
    districts = sorted({district for district, _ in dongs})
    keys = [(d, m) for d in districts for m in recent_months()]
    fetched = await asyncio.gather(*(deals_in(*k) for k in keys))
    nearby = [deal for (district, _), deals in zip(keys, fetched) for deal in deals if (district, deal.dong) in dongs]
    return typical_rent(nearby)


async def rents_of(places: list[dict]) -> dict[str, dict]:
    """동네 id → 월세. 일부를 못 받아도 받은 동네는 돌려주고, 하나도 못 받았을 때만 실패로 본다."""
    found: dict[str, dict] = {}
    failure: Exception | None = None
    # 다섯 곳이 대개 같은 구라서, 차례로 하면 한 번 받은 자료를 다시 쓴다.
    for place in places:
        try:
            rent = await rent_around(place["lat"], place["lng"])
        except (RentUnavailableError, KakaoKeyMissingError, httpx.HTTPError) as e:
            failure = e
            continue
        if rent:
            found[place["id"]] = rent
    if failure and not found:
        raise failure
    return found


async def keep_rents_ready(places_of_schools) -> None:
    """서버가 뜨면 뒤에서 미리 받아 둔다. 처음 보는 사람이 몇 초씩 기다리지 않게 한다."""
    while True:
        missed = 0
        for places in await asyncio.to_thread(places_of_schools):
            try:
                await rents_of(places)
            except Exception as e:  # 한 학교가 실패해도 나머지는 받는다
                missed += 1
                logger.warning(f"Rent warm-up failed: {type(e).__name__}")
            await asyncio.sleep(0.2)
        months = recent_months()
        for key in [k for k in _deals if k[1] not in months]:
            del _deals[key]
        logger.info(f"Rent data ready: {len(_deals)} district-months, {missed} schools missed")
        await asyncio.sleep(600 if missed else 6 * 3600)
