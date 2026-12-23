# backend/tests/test_api.py
from fastapi.testclient import TestClient

import commute_service
from main import app
from naver_client import AddressNotFoundError

client = TestClient(app)


def _search(address="서울시청", max_minutes=None):
    return client.post(
        "/api/commute",
        json={"address": address, "max_commute_minutes": max_minutes},
    )


def test_commute_success_sorted_by_duration(monkeypatch):
    async def fake_geocode(client, address):
        return 37.5665, 126.9780

    monkeypatch.setattr(commute_service, "get_geocode", fake_geocode)

    res = _search()
    assert res.status_code == 200
    body = res.json()
    assert body["home_location"] == {"lat": 37.5665, "lng": 126.9780}
    assert len(body["results"]) > 0
    result_durations = [r["duration_minutes"] for r in body["results"]]
    assert result_durations == sorted(result_durations)


def test_commute_unknown_address_returns_404(monkeypatch):
    async def fake_geocode(client, address):
        raise AddressNotFoundError(address)

    async def no_places(query):
        return []

    monkeypatch.setattr(commute_service, "get_geocode", fake_geocode)
    monkeypatch.setattr(commute_service, "search_keyword", no_places)

    res = _search(address="존재하지않는주소12345")
    assert res.status_code == 404
    assert "주소" in res.json()["detail"]


def test_commute_geocoding_unavailable_returns_503(monkeypatch):
    async def fake_geocode(client, address):
        return None

    async def no_places(query):
        return []

    monkeypatch.setattr(commute_service, "get_geocode", fake_geocode)
    monkeypatch.setattr(commute_service, "search_keyword", no_places)

    # 지어낸 시간을 보여주지 않는다
    assert _search().status_code == 503


def test_commute_max_minutes_filters_results(monkeypatch):
    async def fake_geocode(client, address):
        return 37.5665, 126.9780

    monkeypatch.setattr(commute_service, "get_geocode", fake_geocode)

    res = _search(max_minutes=30)
    assert res.status_code == 200
    assert 0 < len(res.json()["results"]) < 38
    assert all(r["duration_minutes"] <= 30 for r in res.json()["results"])


def test_autocomplete_short_query_returns_empty_without_calling_kakao():
    res = client.get("/api/autocomplete", params={"query": "a"})
    assert res.status_code == 200
    assert res.json() == []


def test_universities_endpoint_returns_static_list():
    res = client.get("/api/universities")
    assert res.status_code == 200
    body = res.json()
    assert len(body) > 0
    assert {"id", "name", "address", "lat", "lng"} <= set(body[0].keys())


def test_health_reports_which_integrations_are_configured():
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    # 값은 환경에 따라 다르지만 키는 항상 있어야 배포 후 원인 파악에 쓸 수 있다
    assert {"naver_keys", "kakao_key", "favorites_store"} <= set(body)


async def _geocode_not_found(client, address):
    raise AddressNotFoundError(address)


def test_commute_with_coords_skips_geocoding(monkeypatch):
    # 자동완성에서 고른 역: 주소("양화로 지하 55")는 지오코딩이 안 되지만 좌표를 이미 안다
    monkeypatch.setattr(commute_service, "get_geocode", _geocode_not_found)

    res = client.post(
        "/api/commute",
        json={"address": "서울 마포구 양화로 지하 55", "lat": 37.5499, "lng": 126.9145},
    )
    assert res.status_code == 200
    assert res.json()["home_location"] == {"lat": 37.5499, "lng": 126.9145}


def test_commute_station_name_falls_back_to_keyword_search(monkeypatch):
    async def fake_keyword(query):
        assert query == "합정역"
        return [{"name": "합정역 2호선", "address": "", "lat": 37.5499, "lng": 126.9145, "category": ""}]

    monkeypatch.setattr(commute_service, "get_geocode", _geocode_not_found)
    monkeypatch.setattr(commute_service, "search_keyword", fake_keyword)

    res = _search(address="합정역")
    assert res.status_code == 200
    assert res.json()["home_location"] == {"lat": 37.5499, "lng": 126.9145}


def test_commute_rejects_out_of_range_coords():
    res = client.post("/api/commute", json={"address": "합정역", "lat": 999, "lng": 126.9})
    assert res.status_code == 422


def test_neighborhoods_of_a_university():
    res = client.get("/api/universities/sogang/neighborhoods")
    assert res.status_code == 200
    rents = {n["name"]: n["monthly_rent"] for n in res.json()}
    assert 30 <= rents["대흥역"] <= 150
    assert client.get("/api/universities/nowhere/neighborhoods").status_code == 404
