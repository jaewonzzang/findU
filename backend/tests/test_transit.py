# backend/tests/test_transit.py
import pytest

from transit.model import access_minutes, crosses_river
from transit.table import commute_table, commutes_from, neighborhoods_near, station_list, stations
from universities import UNIVERSITIES

GANGNAM = (37.4979, 127.0276)
HAPJEONG = (37.5499, 126.9145)


def test_table_covers_every_station_and_university():
    table = commute_table()
    assert set(table) == {u["id"] for u in UNIVERSITIES}
    assert all(len(legs) == len(stations()) for legs in table.values())


# 지도 앱에서 보이는 시간대를 크게 벗어나면 데이터나 상수가 잘못된 것이다
@pytest.mark.parametrize(
    "start, uni, low, high",
    [
        (GANGNAM, "hanyang_seoul", 25, 45),
        (GANGNAM, "snu", 28, 50),
        (HAPJEONG, "sogang", 10, 25),
        (HAPJEONG, "korea", 35, 55),
    ],
)
def test_known_trips_are_plausible(start, uni, low, high):
    assert low <= commutes_from(*start)[uni].minutes <= high


def test_summary_shows_stations_and_transfers():
    assert commutes_from(*GANGNAM)["hanyang_seoul"].summary == "강남역 → 한양대역, 환승 없음"


def test_next_to_campus_is_a_walk():
    sogang = next(u for u in UNIVERSITIES if u["id"] == "sogang")
    commute = commutes_from(sogang["lat"], sogang["lng"])["sogang"]
    assert commute.minutes == 0
    assert commute.summary == "걸어서"


def test_never_walks_across_the_river():
    yeouinaru, mapo = (37.5271, 126.9329), (37.5396, 126.9460)
    assert crosses_river(yeouinaru, mapo)
    assert access_minutes(*yeouinaru, *mapo)[1] is True
    assert not crosses_river(HAPJEONG, mapo)


def test_far_away_start_still_answers():
    busan = commutes_from(35.1151, 129.0415)
    assert min(c.minutes for c in busan.values()) > 120


def test_branch_line_counts_as_transfer():
    yongdap = next(s for s in stations().values() if s.name == "용답")
    # 용답에서 본선으로 가려면 성수에서 갈아탄다
    assert commutes_from(yongdap.lat, yongdap.lng)["konkuk"].summary.endswith("환승 1번")


def test_eungam_loop_runs_one_way():
    by_name = {s.name: k for k, s in stations().items() if s.line == "6"}
    legs = commute_table()["korea"]
    # 연신내에서 고려대 쪽으로 가려면 구산, 응암을 지나간다. 역촌은 한 바퀴를 더 돈다.
    assert legs[by_name["구산"]].minutes < legs[by_name["연신내"]].minutes


def test_station_list_merges_transfers_but_not_namesakes():
    names = {}
    for s in station_list():
        names.setdefault(s["name"], []).append(s["lines"])
    assert names["잠실역"] == [["2호선", "8호선"]]
    assert len(names["양평역"]) == 2  # 서울 5호선과 양평군 경의중앙선
    assert "서울역" in names and "서울역역" not in names


def test_line_9_express_is_used_when_faster():
    by_name = {s.name: s for s in stations().values()}
    # 김포공항에서 중앙대로 가는 길은 급행으로 노량진이나 동작까지 간다
    cau = commutes_from(by_name["김포공항"].lat, by_name["김포공항"].lng)["chungang_seoul"]
    assert cau.summary.endswith("9호선 급행")
    # 급행이 서지 않는 역 사이에서는 완행을 탄다
    heukseok = commutes_from(by_name["신반포"].lat, by_name["신반포"].lng)["chungang_seoul"]
    assert "급행" not in heukseok.summary


def test_neighborhoods_match_searching_from_that_station():
    for uni in UNIVERSITIES:
        found = neighborhoods_near(uni["id"])
        assert len(found) == 5
        assert len({n["name"] for n in found}) == 5
        minutes = [n["duration_minutes"] for n in found]
        assert minutes == sorted(minutes)
        for n in found:
            assert commutes_from(n["lat"], n["lng"])[uni["id"]].minutes == n["duration_minutes"]


def test_neighborhoods_prefer_the_station_people_walk_from():
    assert "회기역" in [n["name"] for n in neighborhoods_near("kyunghee_seoul")]
    assert neighborhoods_near("hanyang_seoul")[0]["name"] == "한양대역"
