# backend/school_pages.py
"""
월세 자료를 프론트 쪽 JSON으로 적는다. 한 달에 한 번만 바뀌므로 서버를 부르지 않고 파일로 내려준다.

- schoolPages.json: 학교별 페이지(findu.page/schools/…)에 쓰는 가까운 동네 5곳
- public/nearby/{대학}.json: 지도에 쓰는 동네. 걸어 다닐 구획(blocks.py)과 40분 안의 모든 역

rents.json, blocks.json이나 지하철 자료를 고치면 다시 실행한다.
"""

import json
from pathlib import Path

from transit.table import commutes_from, neighborhoods_near, station_list
from universities import UNIVERSITIES

_DIR = Path(__file__).parent
PAGES_FILE = _DIR.parent / "frontend" / "src" / "data" / "schoolPages.json"
NEARBY_DIR = _DIR.parent / "frontend" / "public" / "nearby"

NEARBY_MAX_MINUTES = 40
NEARBY_MIN_DEALS = 30  # 싼 순으로 세우면 계약이 적어 튀는 동네가 맨 위에 온다.
WALK = "걸어서"


def _read(name: str) -> dict:
    return json.loads((_DIR / name).read_text(encoding="utf-8"))


def lowest_rent(places: list[dict]) -> float:
    """학교를 눌렀을 때 처음 나오는 "월 …만 원부터". 나누는 순서는 프론트 utils/nearby.ts의 buildSteps와 같다."""
    walkable = [p["rent"] for p in places if p["route"] == WALK]
    reachable = [p for p in places if p["route"] == WALK or p["minutes"] <= NEARBY_MAX_MINUTES]
    if len(reachable) < 3:
        return min(p["rent"] for p in places)
    if walkable:
        return min(walkable)
    first = next(m for m in range(15, NEARBY_MAX_MINUTES + 1, 5) if any(p["minutes"] <= m for p in places))
    return min(p["rent"] for p in places if p["minutes"] <= first)


def build() -> dict:
    rents, dongs = _read("rents.json"), _read("station_dongs.json")
    return {
        "months": rents["months"],
        "from": {id: lowest_rent(places) for id, places in build_nearby().items()},
        "schools": {
            u["id"]: [
                {
                    "name": n["name"],
                    "dongs": sorted({dong for _, dong in dongs.get(n["id"], [])}),
                    "minutes": n["duration_minutes"],
                    "route": n["route_summary"],
                    "rent": n["monthly_rent"],
                    "deals": rents["stations"].get(n["id"], {}).get("count"),
                }
                for n in neighborhoods_near(u["id"])
            ]
            for u in UNIVERSITIES
        },
    }


def dump() -> str:
    return json.dumps(build(), ensure_ascii=False, indent=1) + "\n"


def _rents_of(rent: dict) -> dict:
    return {
        "rent": rent["monthly"],
        "perPyeong": rent["per_pyeong"],
        "deals": rent["count"],
        "villa": rent["villa"],
        "villaDeals": rent["villa_count"],
        "officetel": rent["officetel"],
        "officetelDeals": rent["officetel_count"],
        "multi": rent["multi"],
    }


def build_nearby() -> dict[str, list[dict]]:
    """대학마다 40분 안에 다닐 수 있는 동네를 월세가 싼 순으로."""
    stations, blocks, dongs = _read("rents.json")["stations"], _read("blocks.json"), _read("station_dongs.json")
    found: dict[str, list[dict]] = {
        u["id"]: [
            {
                "id": b["id"],
                "name": b["name"],
                "line": "",
                "lat": b["lat"],
                "lng": b["lng"],
                "minutes": b["minutes"],
                "route": WALK,
                "dongs": [" ".join(b["dong"])],
                "box": b["box"],
                **_rents_of(b),
            }
            for b in blocks[u["id"]]
        ]
        for u in UNIVERSITIES
    }
    closest = {u["id"]: {n["id"] for n in neighborhoods_near(u["id"])} for u in UNIVERSITIES}
    for s in station_list():
        id = f"{s['name']}-{s['lines'][0]}"
        if id not in stations:
            continue
        deals = stations[id]["count"]
        for university, commute in commutes_from(s["lat"], s["lng"]).items():
            reachable = commute.minutes <= NEARBY_MAX_MINUTES and deals >= NEARBY_MIN_DEALS
            # 지하철이 먼 캠퍼스도 비지 않게 가까운 동네 5곳은 늘 넣는다
            if not (reachable or commute.summary == WALK or id in closest[university]):
                continue
            # 걸어 다닐 거리는 구획이 더 자세하다. 구획이 없는 학교에서만 역을 쓴다.
            if commute.summary == WALK and blocks[university]:
                continue
            found[university].append(
                {
                    "id": id,
                    "name": s["name"],
                    "line": s["lines"][0],
                    "lat": round(s["lat"], 5),
                    "lng": round(s["lng"], 5),
                    "minutes": commute.minutes,
                    "route": commute.summary,
                    # 같은 동의 계약을 함께 쓰는 역은 월세가 비슷해서 목록에 하나만 올린다
                    "dongs": [f"{district} {dong}" for district, dong in dongs[id]],
                    **_rents_of(stations[id]),
                }
            )
    for places in found.values():
        places.sort(key=lambda p: (p["rent"], p["minutes"]))
        names = [p["name"] for p in places]
        for p in places:
            line = p.pop("line")
            # 신촌역은 2호선과 경의중앙선 역이 떨어져 있어 노선까지 적는다.
            if names.count(p["name"]) > 1:
                p["name"] = f"{p['name']} {line}"
    return found


def dump_nearby(places: list[dict]) -> str:
    return json.dumps(places, ensure_ascii=False, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    NEARBY_DIR.mkdir(exist_ok=True)
    for university, places in build_nearby().items():
        (NEARBY_DIR / f"{university}.json").write_text(dump_nearby(places), encoding="utf-8")
    PAGES_FILE.write_text(dump(), encoding="utf-8")
    print(f"{PAGES_FILE.name} 저장")
