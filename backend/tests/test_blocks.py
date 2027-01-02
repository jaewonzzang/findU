import json

import blocks
from blocks import build_blocks, campus_dongs, campuses, locate, walk_minutes
from universities import UNIVERSITIES
from update_rents import Deal, typical_rent


def test_every_school_has_a_campus_nearby():
    assert set(campuses()) == set(campus_dongs()) == {u["id"] for u in UNIVERSITIES}
    for u in UNIVERSITIES:
        assert walk_minutes(u["id"], (u["lat"], u["lng"])) <= 10, u["id"]
        assert campus_dongs()[u["id"]]


def test_big_campus_is_measured_from_its_edge():
    # 서울대 정문 앞. 캠퍼스 가운데에서는 20분 가까이 걸린다
    assert walk_minutes("snu", (37.4665, 126.9484)) <= 4


def _points(monkeypatch, points):
    blocks._points.cache_clear()
    monkeypatch.setattr(blocks, "_DIR", _Dir(points))


class _Dir:
    def __init__(self, points):
        self.points = points

    def __truediv__(self, name):
        return self if name == "jibun_points.json" else blocks.Path(blocks.__file__).parent / name

    def read_text(self, encoding):
        return json.dumps(self.points)


def test_unknown_lot_is_placed_between_its_neighbours(monkeypatch):
    _points(monkeypatch, {"1 가동": {"12-1": [37.5, 127], "12-3": [37.5002, 127], "12-9": [37.5001, 127], "30": [37.5, 127], "30-1": [37.52, 127]}})
    assert locate("1", "가동", "12-3") == (37.5002, 127)
    assert abs(locate("1", "가동", "12-2")[0] - 37.5001) < 1e-9
    assert locate("1", "가동", "30-2") is None  # 이웃끼리 2km 떨어져 있다
    assert locate("1", "가동", "77") is None
    blocks._points.cache_clear()


def test_block_needs_three_buildings(monkeypatch):
    spot = [37.5480, 126.9400]
    _points(monkeypatch, {"11440 대흥동": {str(n): spot for n in range(1, 4)}})

    def sogang(buildings):
        deals = [Deal("대흥동", 20, 1000, 60, str(i % buildings + 1)) for i in range(12)]
        return build_blocks({("11440", "대흥동"): deals}, typical_rent)["sogang"]

    assert sogang(2) == []
    (block,) = sogang(3)
    south, west, north, east = block["box"]
    assert south <= spot[0] < north and west <= spot[1] < east
    assert (block["name"], block["monthly"], block["count"]) == ("대흥동", 60, 12)
    blocks._points.cache_clear()
