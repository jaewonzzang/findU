# backend/transit/table.py
"""
모든 역에서 대학 38곳까지 걸리는 시간을 미리 계산해 둔 표.

대학이 고정돼 있으므로 대학에서 거꾸로 최단 경로(다익스트라)를 구하면
한 번에 모든 역의 답이 나온다. 서버가 켜질 때 한 번 계산하고,
검색할 때는 "집 → 역 + 표의 값"이 가장 짧은 역만 고른다.
"""

import csv
import heapq
import json
from collections import defaultdict
from dataclasses import dataclass, replace
from functools import lru_cache
from pathlib import Path

from transit.model import (
    BRANCH_CHANGES,
    BRANCH_WAIT_MIN,
    BUS_PENALTY_MIN,
    EXPRESS_LINE,
    EXPRESS_OF,
    EXPRESS_RATIO,
    EXPRESS_STOPS,
    MISSING_RIDES,
    access_minutes,
    distance_m,
    first_wait_minutes,
)
from universities import UNIVERSITIES

_DIR = Path(__file__).parent
# 데이터의 환승 간선에는 "갈아타기 번거로움" 3분이 들어 있다.
# 경로를 고를 때는 쓰고, 걸리는 시간에서는 뺀다. (같은 승강장 환승에는 없다)
_TRANSFER_PENALTY_MIN = 3
_LINE_9 = [
    "개화", "김포공항", "공항시장", "신방화", "마곡나루", "양천향교", "가양", "증미", "등촌", "염창",
    "신목동", "선유도", "당산", "국회의사당", "여의도", "샛강", "노량진", "노들", "흑석", "동작",
    "구반포", "신반포", "고속터미널", "사평", "신논현", "언주", "선정릉", "삼성중앙", "봉은사", "종합운동장",
    "삼전", "석촌고분", "석촌", "송파나루", "한성백제", "올림픽공원", "둔촌오륜", "중앙보훈병원",
]


@dataclass(frozen=True)
class Station:
    name: str
    line: str
    lat: float
    lng: float


@dataclass(frozen=True, order=True)
class Leg:
    """역에서 대학까지."""

    cost: float  # 경로를 고르는 기준 (환승과 버스의 번거로움 포함)
    minutes: float  # 실제로 걸리는 시간
    transfers: int
    exit_station: str
    exit_by_bus: bool
    express: bool  # 9호선 급행을 타는지


@dataclass(frozen=True)
class Commute:
    minutes: int
    summary: str
    cost: float  # 환승과 버스의 번거로움까지 더한 값


def _read(name: str) -> list[dict]:
    with open(_DIR / name, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def _express_id(node: str) -> str:
    return f"{node}-express"


@lru_cache(maxsize=1)
def stations() -> dict[str, Station]:
    result = {
        r["id"]: Station(r["station_name"], r["line_key"], float(r["lat"]), float(r["lon"]))
        for r in _read("station_nodes.csv")
    }
    # 급행은 완행과 다른 노선처럼 다룬다. 같은 승강장에서 갈아타는 셈이다.
    for node, s in list(result.items()):
        if s.line == EXPRESS_OF and s.name in EXPRESS_STOPS:
            result[_express_id(node)] = replace(s, line=EXPRESS_LINE)
    return result


@lru_cache(maxsize=1)
def _incoming() -> dict[str, list[tuple[str, float, float, int]]]:
    """도착역 → [(출발역, 비용, 시간, 환승 수)]. 대학에서 거꾸로 찾기 위해 뒤집어 둔다."""
    edges = defaultdict(list)
    local_ride = {}  # 완행의 역간 시간
    for e in _read("station_edges.csv"):
        a, b = stations()[e["from_node_id"]], stations()[e["to_node_id"]]
        if a.line == b.line and (a.line, a.name, b.name) in MISSING_RIDES:
            continue
        cost = int(e["seconds"]) / 60
        is_transfer = e["edge_type"] == "TRANSFER"
        penalty = _TRANSFER_PENALTY_MIN if is_transfer and e["source"] != "SHARED" else 0
        start, end = e["from_node_id"], e["to_node_id"]
        edges[end].append((start, cost, cost - penalty, int(is_transfer)))
        if not is_transfer and a.line == EXPRESS_OF:
            local_ride[(start, end)] = cost
        # 다른 노선에서 급행으로 바로 갈아탈 수도 있다. 기다리는 시간만 다르다.
        if is_transfer and _express_id(end) in stations():
            extra = first_wait_minutes(EXPRESS_LINE) - first_wait_minutes(EXPRESS_OF)
            edges[_express_id(end)].append((start, cost + extra, cost - penalty + extra, 1))
        if is_transfer and _express_id(start) in stations():
            edges[end].append((_express_id(start), cost, cost - penalty, 1))
    _add_express(edges, local_ride)
    return edges


def _add_express(edges: dict, local_ride: dict[tuple[str, str], float]) -> None:
    by_name = {s.name: node for node, s in stations().items() if s.line == EXPRESS_OF}
    line = [by_name[name] for name in _LINE_9]
    stops = [by_name[name] for name in EXPRESS_STOPS]
    for a, b in zip(stops, stops[1:]):
        for path in (line[line.index(a) : line.index(b) + 1], line[line.index(a) : line.index(b) + 1][::-1]):
            minutes = sum(local_ride[hop] for hop in zip(path, path[1:])) * EXPRESS_RATIO
            edges[_express_id(path[-1])].append((_express_id(path[0]), minutes, minutes, 0))
    for node in stops:
        to_express, to_local = first_wait_minutes(EXPRESS_LINE), first_wait_minutes(EXPRESS_OF)
        edges[_express_id(node)].append((node, to_express, to_express, 1))
        edges[node].append((_express_id(node), to_local, to_local, 1))


def _changes_train(prev: str, node: str, following: str | None) -> bool:
    """같은 노선에서 지선으로 갈아타는지."""
    if following is None:
        return False
    a, j, b = stations()[prev], stations()[node], stations()[following]
    return a.line == j.line == b.line and (j.line, a.name, j.name, b.name) in BRANCH_CHANGES


def _legs_to(lat: float, lng: float) -> dict[str, Leg]:
    done: dict[str, Leg] = {}
    queue = []
    for node, s in stations().items():
        minutes, by_bus = access_minutes(s.lat, s.lng, lat, lng)
        leg = Leg(minutes + BUS_PENALTY_MIN * by_bus, minutes, 0, s.name, by_bus, s.line == EXPRESS_LINE)
        queue.append((leg.cost, node, "", leg))
    heapq.heapify(queue)
    while queue:
        _, node, following, leg = heapq.heappop(queue)
        if node in done:
            continue
        done[node] = leg
        for prev, cost, minutes, transfers in _incoming()[node]:
            if prev in done:
                continue
            if _changes_train(prev, node, following or None):
                cost += BRANCH_WAIT_MIN + _TRANSFER_PENALTY_MIN
                minutes += BRANCH_WAIT_MIN
                transfers += 1
            longer = replace(
                leg,
                cost=leg.cost + cost,
                minutes=leg.minutes + minutes,
                transfers=leg.transfers + transfers,
                express=leg.express or stations()[prev].line == EXPRESS_LINE,
            )
            heapq.heappush(queue, (longer.cost, prev, node, longer))
    return done


@lru_cache(maxsize=1)
def commute_table() -> dict[str, dict[str, Leg]]:
    return {u["id"]: _legs_to(u["lat"], u["lng"]) for u in UNIVERSITIES}


def _station_label(name: str) -> str:
    return name if name.endswith("역") else f"{name}역"


def commutes_from(lat: float, lng: float) -> dict[str, Commute]:
    """출발지에서 모든 대학까지."""
    boarding = []
    for node, s in stations().items():
        access, by_bus = access_minutes(lat, lng, s.lat, s.lng)
        boarding.append((node, s.name, access + first_wait_minutes(s.line), by_bus))

    result = {}
    for uni in UNIVERSITIES:
        legs = commute_table()[uni["id"]]
        node, name, access, to_station_by_bus = min(
            boarding, key=lambda b: b[2] + BUS_PENALTY_MIN * b[3] + legs[b[0]].cost
        )
        leg = legs[node]
        direct, by_bus = access_minutes(lat, lng, uni["lat"], uni["lng"])

        # 한 정거장도 타지 않는 경로는 지하철을 타는 게 아니다.
        direct_cost = direct + BUS_PENALTY_MIN * by_bus
        ride_cost = access + BUS_PENALTY_MIN * to_station_by_bus + leg.cost
        if direct_cost <= ride_cost or leg.exit_station == name:
            result[uni["id"]] = Commute(round(direct), "버스로 어림한 시간" if by_bus else "걸어서", direct_cost)
            continue
        stops = [_station_label(name), _station_label(leg.exit_station)]
        if to_station_by_bus:
            stops.insert(0, "버스")
        if leg.exit_by_bus:
            stops.append("버스")
        transfers = f"환승 {leg.transfers}번" if leg.transfers else "환승 없음"
        express = ", 9호선 급행" if leg.express else ""
        summary = f"{' → '.join(stops)}, {transfers}{express}"
        result[uni["id"]] = Commute(round(access + leg.minutes), summary, ride_cost)
    return result


def _line_label(line: str) -> str:
    return f"{line}호선" if line.isdigit() else line.removeprefix("수도권 경량도시철도 ")


@lru_cache(maxsize=1)
def station_list() -> list[dict]:
    """환승역을 하나로 묶은 역 목록. 이름만 같고 떨어진 역(5호선 양평과 경의중앙선 양평)은 따로 둔다."""
    groups: list[dict] = []
    by_name = defaultdict(list)
    for s in stations().values():
        if s.line == EXPRESS_LINE:
            continue
        for g in by_name[s.name]:
            if distance_m(g["lat"], g["lng"], s.lat, s.lng) < 500:
                g["lines"].append(_line_label(s.line))
                break
        else:
            g = {"name": _station_label(s.name), "lines": [_line_label(s.line)], "lat": s.lat, "lng": s.lng}
            by_name[s.name].append(g)
            groups.append(g)
    return groups


@lru_cache(maxsize=1)
def _rents() -> dict[str, float]:
    """역 id → 대략적인 월세(만 원). update_rents.py가 한 달에 한 번 고친다."""
    saved = json.loads(Path(__file__).parent.with_name("rents.json").read_text(encoding="utf-8"))
    return {id: rent["monthly"] for id, rent in saved["stations"].items()}


NEIGHBORHOOD_COUNT = 5
_CANDIDATES = 20


@lru_cache(maxsize=None)
def neighborhoods_near(university_id: str) -> list[dict]:
    """대학에 다니기 좋은 역 몇 곳. 역 앞에서 출발한다고 보고 시간을 잰다.

    표에서 후보를 추린 뒤 commutes_from으로 다시 구한다. 그래야 그 역을 집으로 검색한 결과와 시간이 같다.
    고를 때는 번거로움까지 본다. 시간만 보면 걸어가는 역 대신 버스로 어림한 먼 역이 올라온다.
    """
    cost_by_name: dict[str, float] = {}
    for node, leg in commute_table()[university_id].items():
        label = _station_label(stations()[node].name)
        cost_by_name[label] = min(leg.cost, cost_by_name.get(label, leg.cost))
    candidates = sorted(station_list(), key=lambda s: cost_by_name[s["name"]])[:_CANDIDATES]

    found = [(commutes_from(s["lat"], s["lng"])[university_id], s) for s in candidates]
    found = sorted(found, key=lambda f: f[0].cost)[:NEIGHBORHOOD_COUNT]
    found.sort(key=lambda f: f[0].minutes)
    names = [s["name"] for _, s in found]
    return [
        {
            "id": f"{s['name']}-{s['lines'][0]}",
            # 신촌역은 2호선과 경의중앙선 역이 떨어져 있어 노선까지 적는다.
            "name": f"{s['name']} {s['lines'][0]}" if names.count(s["name"]) > 1 else s["name"],
            "lat": s["lat"],
            "lng": s["lng"],
            "duration_minutes": commute.minutes,
            "route_summary": commute.summary,
            "monthly_rent": _rents().get(f"{s['name']}-{s['lines'][0]}"),
        }
        for commute, s in found
    ]
