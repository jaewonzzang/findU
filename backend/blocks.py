# backend/blocks.py
"""
대학에서 걸어 다닐 수 있는 곳을 350m 네모로 나눠 구획마다 월세를 낸다.

역이 없는 학교도 많고 역 하나가 여러 동네를 뭉뚱그려서, 걸어 다닐 거리는 역 대신 구획으로 본다.
지도를 움직일 때마다 다시 묶는 방식은 묶음이 계속 바뀌어 가격을 견줄 수 없어 고정된 네모를 쓴다.

- 계약의 위치: 빌라와 오피스텔은 번지가 적혀 있다. 같은 번지에 있는 가게의 좌표(jibun_points.json)를 쓰고, 없으면
  같은 본번에서 부번이 가까운 세 곳의 가운데로 어림한다. 어림한 곳의 90%는 82m 안에 든다. 다가구는 번지가 없어 넣지 못한다.
- 걷는 시간: 큰 캠퍼스는 가운데에서 재면 둘레 동네가 모두 멀어져서 캠퍼스 경계(campuses.json)에서 잰다.
"""

import json
import math
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path

from transit.model import WALK_DETOUR, WALK_M_PER_MIN
from transit.table import station_list
from universities import UNIVERSITIES

_DIR = Path(__file__).parent

SIZE_M = 350
WALK_MINUTES = 15  # 캠퍼스 경계에서
MIN_BUILDINGS = 3  # 건물 하나가 값을 정하지 않게
STATION_MAX_M = 1000  # 역이 이보다 멀면 이름에 쓰지 않는다
MAX_SPREAD_M = 150  # 어림에 쓴 번지들이 이보다 퍼져 있으면 믿지 않는다

LAT_M = 110_950  # 위도 1도
LNG_M = 88_300  # 수도권에서 경도 1도

Point = tuple[float, float]


def _metres(a: Point, b: Point) -> float:
    return math.hypot((a[0] - b[0]) * LAT_M, (a[1] - b[1]) * LNG_M)


@lru_cache(maxsize=1)
def _points() -> dict[str, dict[str, dict[str, Point]]]:
    """'시군구 동' → 본번 → 번지 → 좌표"""
    found = {}
    for dong, points in json.loads((_DIR / "jibun_points.json").read_text(encoding="utf-8")).items():
        found[dong] = defaultdict(dict)
        for jibun, point in points.items():
            found[dong][jibun.split("-")[0]][jibun] = tuple(point)
    return found


@lru_cache(maxsize=1)
def campuses() -> dict[str, list[list[Point]]]:
    return json.loads((_DIR / "campuses.json").read_text(encoding="utf-8"))["schools"]


@lru_cache(maxsize=1)
def campus_dongs() -> dict[str, list[list[str]]]:
    return json.loads((_DIR / "campus_dongs.json").read_text(encoding="utf-8"))


def locate(district: str, dong: str, jibun: str) -> Point | None:
    same_main = _points().get(f"{district} {dong}", {}).get(jibun.split("-")[0])
    if not same_main:
        return None
    if jibun in same_main:
        return same_main[jibun]
    sub = lambda j: int(j.split("-")[1]) if "-" in j else 0
    near = [same_main[j] for j in sorted(same_main, key=lambda j: abs(sub(j) - sub(jibun)))[:3]]
    middle = (sum(p[0] for p in near) / len(near), sum(p[1] for p in near) / len(near))
    return middle if all(_metres(middle, p) <= MAX_SPREAD_M for p in near) else None


def _to_edge(p: Point, a: Point, b: Point) -> float:
    ax, ay = (a[1] - p[1]) * LNG_M, (a[0] - p[0]) * LAT_M
    dx, dy = (b[1] - p[1]) * LNG_M - ax, (b[0] - p[0]) * LAT_M - ay
    length = dx * dx + dy * dy
    t = 0 if not length else max(0, min(1, -(ax * dx + ay * dy) / length))
    return math.hypot(ax + t * dx, ay + t * dy)


def walk_minutes(school: str, p: Point) -> int:
    metres = min(_to_edge(p, a, b) for ring in campuses()[school] for a, b in zip(ring, ring[1:]))
    return max(1, round(metres * WALK_DETOUR / WALK_M_PER_MIN))


_SIDES = ("동쪽", "북동쪽", "북쪽", "북서쪽", "서쪽", "남서쪽", "남쪽", "남동쪽")


def _side(p: Point, middle: Point) -> str:
    angle = math.atan2((p[0] - middle[0]) * LAT_M, (p[1] - middle[1]) * LNG_M)
    return _SIDES[round(angle / (math.pi / 4)) % 8]


def _name_all(blocks: list[dict], school: Point) -> None:
    """동에 구획이 하나면 "대흥동", 여럿이면 가까운 역을 기준으로 "대흥역 북서쪽"이라고 부른다."""
    def landmark(b: dict) -> str:
        here = (b["lat"], b["lng"])
        station = min(station_list(), key=lambda s: _metres(here, (s["lat"], s["lng"])))
        place = (station["lat"], station["lng"])
        if _metres(here, place) > STATION_MAX_M:
            return f"학교 {_side(here, school)}"
        return f"{station['name']} {_side(here, place)}"

    def same_names() -> list[list[dict]]:
        by = defaultdict(list)
        for b in blocks:
            by[b["name"]].append(b)
        return [group for group in by.values() if len(group) > 1]

    for group in same_names():
        for b in group:
            b["name"] = landmark(b)
    for group in same_names():
        for b in group:
            b["name"] = f"{b['dong'][1]} {b['name']}"
    for group in same_names():
        for i, b in enumerate(sorted(group, key=lambda b: b["minutes"]), 1):
            b["name"] = f"{b['name']} {i}"


def build_blocks(deals_by_dong: dict[tuple[str, str], list], summarize) -> dict[str, list[dict]]:
    """summarize: 계약 목록 → 월세 요약(없으면 None). update_rents.typical_rent를 넘겨받는다."""
    squares: dict[tuple[int, int], list] = defaultdict(list)
    for (district, dong), deals in deals_by_dong.items():
        for deal in deals:
            point = deal.jibun and locate(district, dong, deal.jibun)
            if point:
                squares[math.floor(point[0] * LAT_M / SIZE_M), math.floor(point[1] * LNG_M / SIZE_M)].append(
                    (point, (district, dong), deal)
                )
    summaries = {}
    for (row, col), found in squares.items():
        if len({(dong, deal.jibun) for _, dong, deal in found}) < MIN_BUILDINGS:
            continue
        rent = summarize([deal for _, _, deal in found])
        if not rent:
            continue
        district, dong = Counter(dong for _, dong, _ in found).most_common(1)[0][0]
        corner = lambda r, c: [round(r * SIZE_M / LAT_M, 6), round(c * SIZE_M / LNG_M, 6)]
        summaries[row, col] = {
            "id": f"b{row}-{col}",
            "dong": [district, dong],
            "lat": round(sum(p[0] for p, _, _ in found) / len(found), 5),
            "lng": round(sum(p[1] for p, _, _ in found) / len(found), 5),
            "box": corner(row, col) + corner(row + 1, col + 1),
            **rent,
        }

    result = {}
    for u in UNIVERSITIES:
        near = []
        for block in summaries.values():
            if abs(block["lat"] - u["lat"]) > 0.05 or abs(block["lng"] - u["lng"]) > 0.05:
                continue
            minutes = walk_minutes(u["id"], (block["lat"], block["lng"]))
            if minutes <= WALK_MINUTES:
                near.append({**block, "name": block["dong"][1], "minutes": minutes})
        _name_all(near, (u["lat"], u["lng"]))
        result[u["id"]] = sorted(near, key=lambda b: (b["monthly"], b["minutes"]))
    return result
