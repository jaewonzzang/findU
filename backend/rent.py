# backend/rent.py
"""
국토교통부 연립다세대 전월세 실거래가로 역 근처 월세를 요약한다.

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
from kakao_client import regions_at

logger = logging.getLogger("uvicorn.error")

RENT_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcRHRent/getRTMSDataSvcRHRent"
PAGE_SIZE = 1000
MONTHS = 3
ROOM_MAX_M2 = 40  # 혼자 사는 집으로 볼 크기
AROUND_M = 400

_KST = timezone(timedelta(hours=9))
_deals: dict[tuple[str, str], list["Deal"]] = {}  # (시군구, 계약월) → 계약. 지난달까지만 받으므로 다시 받지 않는다.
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
        try:
            async with _limit:
                res = await http_client().get(RENT_URL, params=params, timeout=20.0)
        except httpx.HTTPError as e:
            # httpx 오류 문구에는 인증키가 든 주소가 들어갈 수 있어 종류만 남긴다.
            raise RentUnavailableError(type(e).__name__) from None
        if res.status_code != 200:
            raise RentUnavailableError(f"HTTP {res.status_code}")
        deals, total = parse_deals(res.text)
        found += deals
        if not deals or len(found) >= total:
            break
        page += 1
    _deals[(district, month)] = found
    return found


async def dongs_around(lat: float, lng: float) -> set[tuple[str, str]]:
    """역 앞과 동서남북으로 조금 떨어진 곳의 (시군구 코드, 법정동 이름)."""
    dlat = AROUND_M / 111_320
    dlng = dlat / math.cos(math.radians(lat))
    points = [(lat, lng), (lat + dlat, lng), (lat - dlat, lng), (lat, lng + dlng), (lat, lng - dlng)]
    return {r for found in await asyncio.gather(*(regions_at(*p) for p in points)) for r in found}


def summarize(deals: list[Deal]) -> dict:
    rooms = [d for d in deals if d.monthly > 0 and 0 < d.area_m2 <= ROOM_MAX_M2]
    if len(rooms) < 2:
        return {"count": len(rooms)}
    quarters = lambda values: [round(q) for q in statistics.quantiles(values, n=4)]
    return {
        "count": len(rooms),
        "monthly": quarters([d.monthly for d in rooms]),
        "deposit": quarters([d.deposit for d in rooms]),
        "area_m2": quarters([d.area_m2 for d in rooms]),
        # 보증금이 크면 월세가 작아 그냥 섞으면 싸 보인다. 보증금이 비슷한 계약끼리 따로 본다.
        "monthly_when_deposit_up_to_2000": (
            quarters(low) if len(low := [d.monthly for d in rooms if d.deposit <= 2000]) >= 2 else None
        ),
        "count_deposit_up_to_2000": len(low),
    }


async def rent_around(lat: float, lng: float) -> dict:
    dongs = await dongs_around(lat, lng)
    districts = sorted({district for district, _ in dongs})
    keys = [(d, m) for d in districts for m in recent_months()]
    fetched = await asyncio.gather(*(deals_in(*k) for k in keys))
    nearby = [deal for (district, _), deals in zip(keys, fetched) for deal in deals if (district, deal.dong) in dongs]
    return {"dongs": sorted(name for _, name in dongs), "all_deals": len(nearby), **summarize(nearby)}
