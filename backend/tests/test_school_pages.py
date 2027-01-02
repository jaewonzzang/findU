import re

from school_pages import NEARBY_DIR, PAGES_FILE, WALK, build, build_nearby, dump, dump_nearby, lowest_rent
from universities import UNIVERSITIES


def test_saved_file_is_up_to_date():
    assert PAGES_FILE.read_text(encoding="utf-8") == dump(), "python school_pages.py를 다시 실행해야 한다"


def test_every_school_has_places_with_rent():
    schools = build()["schools"]
    assert len(schools) == 38
    for id, places in schools.items():
        assert len(places) == 5, id
        assert any(p["rent"] for p in places), id
        assert all((p["rent"] is None) == (p["deals"] is None) for p in places), id


def test_frontend_has_the_same_locations():
    source = (PAGES_FILE.parent / "universities.ts").read_text(encoding="utf-8")
    found = re.findall(r'id: "(\w+)".*?latitude: ([\d.]+), longitude: ([\d.]+)', source)
    assert {id: (float(lat), float(lng)) for id, lat, lng in found} == {
        u["id"]: (u["lat"], u["lng"]) for u in UNIVERSITIES
    }


def test_nearby_files_are_up_to_date():
    nearby = build_nearby()
    assert {f.stem for f in NEARBY_DIR.glob("*.json")} == set(nearby)
    for id, places in nearby.items():
        saved = (NEARBY_DIR / f"{id}.json").read_text(encoding="utf-8")
        assert saved == dump_nearby(places), "python school_pages.py를 다시 실행해야 한다"
        assert places, id
        assert [p["rent"] for p in places] == sorted(p["rent"] for p in places)
        assert len({p["name"] for p in places}) == len(places), id


def test_nearby_reaches_past_walking_distance():
    sogang = {p["name"]: p for p in build_nearby()["sogang"]}
    walkable = [p for p in sogang.values() if p["route"] == WALK]
    assert len(walkable) > 10
    assert all("box" in p for p in walkable)  # 구획이 있으면 걸어 다닐 역은 쓰지 않는다
    assert 20 <= sogang["증산역"]["minutes"] <= 32


def test_lowest_rent_matches_the_first_step():
    walk = {"route": WALK, "minutes": 5, "rent": 60}
    far = [{"route": "버스", "minutes": m, "rent": r} for m, r in ((18, 50), (19, 48), (35, 30))]
    assert lowest_rent([walk, *far]) == 60  # 걸어 다닐 곳이 있으면 그중에서
    assert lowest_rent(far) == 48  # 없으면 가장 가까운 시간에서
    assert lowest_rent(far[1:]) == 30  # 너무 적으면 나누지 않는다
