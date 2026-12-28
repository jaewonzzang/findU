import re

from school_pages import PAGES_FILE, build, dump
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
