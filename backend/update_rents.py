# backend/update_rents.py
"""
국토교통부 전월세 실거래가로 역 근처 원룸 월세 시세를 어림한다. 연립다세대(빌라), 단독·다가구, 오피스텔을 함께 본다.

자료에는 좌표가 없고 법정동까지만 나온다. 그래서 역과 동서남북 400m 네 점이 속한 법정동(station_dongs.json)의
최근 계약을 모은다. 실거래 신고라서 부르는 값이 아니라 실제로 계약한 금액이다.

station_dongs.json은 국가공간정보포털 법정동 경계(2023-07-29, github.com/KnellBalm/kr-admin-geojson)로 만들었다.
한 대학이라도 40분 안에 갈 수 있는 역이 모두 들어 있다.
경계 자료보다 뒤에 바뀐 시군구는 새 코드로 고쳤다. 또 바뀌면 이 파일도 고쳐야 한다. 옛 코드로 물으면 오류 없이 0건이 온다.
- 인천(2026년 7월): 중구·동구 → 제물포구 28125, 서구 → 서해구 28275
- 화성(2026년 2월): 효행구 41593, 병점구 41595, 동탄구 41597
- 부천(2024년 1월): 원미구 41192, 소사구 41194, 오정구 41196. 동이 어느 구인지 몰라도 되게 셋 다 적었다.

한 달에 한 번 GitHub Actions가 실행해 rents.json을 고친다. 서버는 그 파일만 읽는다.
"""

import asyncio
import json
import os
import statistics
import xml.etree.ElementTree as ET
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import unquote

import httpx

from http_client import http_client

RENTS_FILE = Path(__file__).with_name("rents.json")
DONGS_FILE = Path(__file__).with_name("station_dongs.json")

BASE_URL = "https://apis.data.go.kr/1613000"
# 이름 → (주소, 면적 항목). 단독·다가구는 전용면적이 없고 계약면적만 있다.
SOURCES = {
    "빌라": (f"{BASE_URL}/RTMSDataSvcRHRent/getRTMSDataSvcRHRent", "excluUseAr"),
    "다가구": (f"{BASE_URL}/RTMSDataSvcSHRent/getRTMSDataSvcSHRent", "totalFloorAr"),
    "오피스텔": (f"{BASE_URL}/RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent", "excluUseAr"),
}
PAGE_SIZE = 1000
MONTHS = 3
ROOM_MAX_M2 = 40  # 혼자 사는 집으로 볼 크기
DEPOSIT_MAX = 2000  # 만 원
MIN_DEALS = 10
M2_PER_PYEONG = 3.305785
ATTEMPTS = 6
RETRY_SECONDS = 2

_KST = timezone(timedelta(hours=9))
_deals: dict[tuple[str, str, str], list["Deal"]] = {}  # (종류, 시군구, 계약월) → 계약. 역마다 같은 구를 다시 받지 않게 둔다.
_limit = asyncio.Semaphore(3)


class RentUnavailableError(Exception):
    """월세 자료를 받을 수 없는 경우. 인증키가 섞이지 않게 이유만 담는다."""


@dataclass(frozen=True)
class Deal:
    dong: str
    area_m2: float
    deposit: int  # 만 원
    monthly: int  # 만 원
    exclusive: bool = True  # 전용면적인지. 다가구는 복도까지 들어간 계약면적이라 평당 값을 낼 때 뺀다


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


def parse_deals(body: str, area_field: str) -> tuple[list[Deal], int]:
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
            area_m2=_number(item.findtext(area_field)),
            deposit=int(_number(item.findtext("deposit"))),
            monthly=int(_number(item.findtext("monthlyRent"))),
            exclusive=area_field == "excluUseAr",
        )
        for item in root.iter("item")
    ]
    return deals, int(root.findtext(".//totalCount") or 0)


async def _get(url: str, params: dict) -> httpx.Response:
    # 가끔 답이 없거나(시간 초과) 너무 많이 물었다고(429) 한다. 갈수록 길게 쉬었다가 다시 묻는다.
    for attempt in range(ATTEMPTS):
        last = attempt == ATTEMPTS - 1
        try:
            async with _limit:
                res = await http_client().get(url, params=params, timeout=20.0)
            if res.status_code != 429 or last:
                return res
        except httpx.HTTPError as e:
            if last or not isinstance(e, httpx.TransportError):
                # httpx 오류 문구에는 인증키가 든 주소가 들어갈 수 있어 종류만 남긴다.
                raise RentUnavailableError(type(e).__name__) from None
        await asyncio.sleep(RETRY_SECONDS * 2**attempt)


async def deals_in(source: str, district: str, month: str) -> list[Deal]:
    key = (source, district, month)
    if key in _deals:
        return _deals[key]
    url, area_field = SOURCES[source]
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
        res = await _get(url, params)
        if res.status_code != 200:
            raise RentUnavailableError(f"{source} HTTP {res.status_code}")
        deals, total = parse_deals(res.text, area_field)
        found += deals
        if not deals or len(found) >= total:
            break
        page += 1
    # 시세에 쓰는 계약만 들고 있는다.
    _deals[key] = [d for d in found if is_room(d)]
    return _deals[key]


def is_room(deal: Deal) -> bool:
    return deal.monthly > 0 and 0 < deal.area_m2 <= ROOM_MAX_M2 and deal.deposit <= DEPOSIT_MAX


def typical_rent(deals: list[Deal]) -> dict | None:
    """동네의 대략적인 월세(만 원). 계약이 적으면 몇 건에 휘둘리므로 알려주지 않는다.

    보증금이 크면 월세가 작아 그냥 섞으면 싸 보인다. 그래서 보증금이 작은 계약만 본다.
    유난히 싸거나 비싼 방에 끌려가지 않게 양쪽 4분의 1씩 빼고 평균을 낸다.
    """
    rooms = [d for d in deals if is_room(d)]
    monthly = _middle_mean([d.monthly for d in rooms])
    if monthly is None:
        return None
    per_pyeong = _middle_mean([d.monthly / d.area_m2 * M2_PER_PYEONG for d in rooms if d.exclusive])
    return {"monthly": monthly, "count": len(rooms), "per_pyeong": per_pyeong}


def _middle_mean(values: list[float]) -> float | None:
    if len(values) < MIN_DEALS:
        return None
    values = sorted(values)
    cut = len(values) // 4
    return round(statistics.fmean(values[cut : len(values) - cut]), 1)


async def rent_in(dongs: set[tuple[str, str]]) -> dict | None:
    districts = sorted({district for district, _ in dongs})
    keys = [(s, d, m) for s in SOURCES for d in districts for m in recent_months()]
    fetched = await asyncio.gather(*(deals_in(*k) for k in keys))
    # 읍·면은 자료에 "초월읍 쌍동리"처럼 리까지 적혀 있어 앞부분만 견준다.
    nearby = [
        deal for (_, district, _), deals in zip(keys, fetched) for deal in deals
        if (district, deal.dong.split(" ")[0]) in dongs
    ]
    return typical_rent(nearby)


async def main() -> None:
    station_dongs = json.loads(DONGS_FILE.read_text(encoding="utf-8"))
    found = {}
    for id, dongs in station_dongs.items():
        rent = await rent_in({(district, dong) for district, dong in dongs})
        if rent:
            found[id] = rent
    before = json.loads(RENTS_FILE.read_text(encoding="utf-8"))["monthly"]
    # 자료가 덜 왔을 때 멀쩡한 월세를 지우지 않는다.
    if len(found) < len(before) * 0.8:
        raise SystemExit(f"월세가 있는 동네가 {len(before)}곳에서 {len(found)}곳으로 줄어 저장하지 않음")
    data = {
        "months": recent_months(),
        "rooms": {s: sum(len(v) for k, v in _deals.items() if k[0] == s) for s in SOURCES},
        "monthly": {id: rent["monthly"] for id, rent in found.items()},
        "count": {id: rent["count"] for id, rent in found.items()},
        # 평당 월세 (만 원, 전용면적). 빌라와 오피스텔 계약이 적은 동네는 없다.
        "per_pyeong": {id: rent["per_pyeong"] for id, rent in found.items() if rent["per_pyeong"]},
    }
    RENTS_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(station_dongs)}곳 중 {len(found)}곳 저장, 본 계약 {data['rooms']}")
    counts = Counter()
    for (_, district, _), deals in _deals.items():
        counts[district] += len(deals)
    empty = sorted(district for district, count in counts.items() if not count)
    if empty:
        print(f"계약이 하나도 없는 시군구 {empty} — 코드가 바뀌었는지 확인할 것")


if __name__ == "__main__":
    asyncio.run(main())
