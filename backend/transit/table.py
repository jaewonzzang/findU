# backend/transit/table.py
"""
모든 역에서 대학 38곳까지 걸리는 시간을 미리 계산해 둔 표.

대학이 고정돼 있으므로 대학에서 거꾸로 최단 경로(다익스트라)를 구하면
한 번에 모든 역의 답이 나온다. 서버가 켜질 때 한 번 계산하고,
검색할 때는 "집 → 역 + 표의 값"이 가장 짧은 역만 고른다.
"""

import csv
import heapq
from collections import defaultdict
from dataclasses import dataclass, replace
from functools import lru_cache
from pathlib import Path

from transit.model import (
    BRANCH_CHANGES,
    BRANCH_WAIT_MIN,
    BUS_PENALTY_MIN,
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


@dataclass(frozen=True)
class Commute:
    minutes: int
    summary: str


def _read(name: str) -> list[dict]:
    with open(_DIR / name, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


@lru_cache(maxsize=1)
def stations() -> dict[str, Station]:
    return {
        r["id"]: Station(r["station_name"], r["line_key"], float(r["lat"]), float(r["lon"]))
        for r in _read("station_nodes.csv")
    }


@lru_cache(maxsize=1)
def _incoming() -> dict[str, list[tuple[str, float, float, int]]]:
    """도착역 → [(출발역, 비용, 시간, 환승 수)]. 대학에서 거꾸로 찾기 위해 뒤집어 둔다."""
    edges = defaultdict(list)
    for e in _read("station_edges.csv"):
        a, b = stations()[e["from_node_id"]], stations()[e["to_node_id"]]
        if a.line == b.line and (a.line, a.name, b.name) in MISSING_RIDES:
            continue
        cost = int(e["seconds"]) / 60
        is_transfer = e["edge_type"] == "TRANSFER"
        penalty = _TRANSFER_PENALTY_MIN if is_transfer and e["source"] != "SHARED" else 0
        edges[e["to_node_id"]].append((e["from_node_id"], cost, cost - penalty, int(is_transfer)))
    return edges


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
        leg = Leg(minutes + BUS_PENALTY_MIN * by_bus, minutes, 0, s.name, by_bus)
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
                leg, cost=leg.cost + cost, minutes=leg.minutes + minutes, transfers=leg.transfers + transfers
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
        if direct + BUS_PENALTY_MIN * by_bus <= access + BUS_PENALTY_MIN * to_station_by_bus + leg.cost or leg.exit_station == name:
            result[uni["id"]] = Commute(round(direct), "버스로 어림한 시간" if by_bus else "걸어서")
            continue
        stops = [_station_label(name), _station_label(leg.exit_station)]
        if to_station_by_bus:
            stops.insert(0, "버스")
        if leg.exit_by_bus:
            stops.append("버스")
        transfers = f"환승 {leg.transfers}번" if leg.transfers else "환승 없음"
        result[uni["id"]] = Commute(round(access + leg.minutes), f"{' → '.join(stops)}, {transfers}")
    return result


def _line_label(line: str) -> str:
    return f"{line}호선" if line.isdigit() else line.removeprefix("수도권 경량도시철도 ")


@lru_cache(maxsize=1)
def station_list() -> list[dict]:
    """환승역을 하나로 묶은 역 목록. 이름만 같고 떨어진 역(5호선 양평과 경의중앙선 양평)은 따로 둔다."""
    groups: list[dict] = []
    by_name = defaultdict(list)
    for s in stations().values():
        for g in by_name[s.name]:
            if distance_m(g["lat"], g["lng"], s.lat, s.lng) < 500:
                g["lines"].append(_line_label(s.line))
                break
        else:
            g = {"name": _station_label(s.name), "lines": [_line_label(s.line)], "lat": s.lat, "lng": s.lng}
            by_name[s.name].append(g)
            groups.append(g)
    return groups
