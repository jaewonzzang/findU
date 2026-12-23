import asyncio
from datetime import datetime

import httpx
import pytest
from fastapi.testclient import TestClient

import rent
from main import app
from rent import Deal, RentUnavailableError, parse_deals, recent_months, typical_rent

client = TestClient(app)


def _xml(items, total=None):
    rows = "".join(
        f"<item><umdNm>{d}</umdNm><excluUseAr>{a}</excluUseAr><deposit>{p}</deposit><monthlyRent>{m}</monthlyRent></item>"
        for d, a, p, m in items
    )
    return (
        "<response><header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header>"
        f"<body><items>{rows}</items><totalCount>{total or len(items)}</totalCount></body></response>"
    )


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    rent._deals.clear()
    rent._dongs.clear()
    monkeypatch.setenv("DATA_GO_KR_KEY", "a%2Bb%3D%3D")
    yield
    rent._deals.clear()
    rent._dongs.clear()


def test_parses_amounts_with_commas():
    deals, total = parse_deals(_xml([("대흥동", "29.7", " 1,000", "65")]))
    assert deals == [Deal("대흥동", 29.7, 1000, 65)]
    assert total == 1


def test_key_error_is_reported():
    body = (
        "<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg>"
        "<returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg></cmmMsgHeader></OpenAPI_ServiceResponse>"
    )
    with pytest.raises(RentUnavailableError, match="NOT_REGISTERED"):
        parse_deals(body)


def test_recent_months_cross_new_year():
    assert recent_months(datetime(2027, 1, 5)) == ["202610", "202611", "202612"]
    assert recent_months(datetime(2026, 12, 23)) == ["202609", "202610", "202611"]


def test_typical_rent_ignores_jeonse_big_homes_and_big_deposits():
    rooms = [Deal("a", 20, 1000, m) for m in (50, 55, 58, 60, 62, 62, 63, 65, 70, 90)]
    others = [Deal("a", 20, 20000, 0), Deal("a", 80, 1000, 200), Deal("a", 20, 9000, 10)]
    assert typical_rent(rooms + others) == {"monthly": 60, "count": 10}


def test_too_few_deals_give_no_rent():
    assert typical_rent([Deal("a", 20, 1000, 60)] * 9) is None


def _fake_http(monkeypatch, handler):
    monkeypatch.setattr(rent, "http_client", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))


def test_endpoint_reads_every_page_and_decodes_key(monkeypatch):
    seen = []

    def handler(request):
        seen.append(request.url.params)
        page = int(request.url.params["pageNo"])
        return httpx.Response(200, text=_xml([("대흥동", 20, "1,000", 50 + page)] * 2 + [("먼동", 20, 100, 1)], total=6))

    async def regions(lat, lng):
        return [("11440", "대흥동")]

    _fake_http(monkeypatch, handler)
    monkeypatch.setattr(rent, "regions_at", regions)
    body = client.get("/api/universities/sogang/rents").json()
    assert seen[0]["serviceKey"] == "a+b=="
    assert len(seen) == 6  # 석 달 × 두 쪽. 역 다섯 곳이 같은 구라 한 번만 받는다
    assert len(body) == 5
    assert body[0]["monthly"] == 50 and body[0]["count"] == 12


def test_failure_never_shows_the_key(monkeypatch):
    def handler(request):
        raise httpx.ConnectError(f"failed {request.url}")

    async def regions(lat, lng):
        return [("11440", "대흥동")]

    _fake_http(monkeypatch, handler)
    monkeypatch.setattr(rent, "regions_at", regions)
    res = client.get("/api/universities/sogang/rents")
    assert res.status_code == 503
    assert "a%2Bb" not in res.text and "a+b" not in res.text


def test_slow_answer_is_asked_again(monkeypatch):
    calls = []

    def handler(request):
        calls.append(1)
        if len(calls) == 1:
            raise httpx.ReadTimeout("slow")
        return httpx.Response(200, text=_xml([("대흥동", 20, 1000, 60)] * 10))

    async def regions(lat, lng):
        return [("11440", "대흥동")]

    _fake_http(monkeypatch, handler)
    monkeypatch.setattr(rent, "regions_at", regions)
    assert client.get("/api/universities/sogang/rents").json()[0]["monthly"] == 60


def test_one_failed_place_does_not_hide_the_others(monkeypatch):
    async def around(lat, lng):
        if lng == 1:
            raise RentUnavailableError("ReadTimeout")
        return {"monthly": 60, "count": 20}

    monkeypatch.setattr(rent, "rent_around", around)
    places = [{"id": "a", "lat": 0, "lng": 1}, {"id": "b", "lat": 0, "lng": 2}]
    assert asyncio.run(rent.rents_of(places)) == {"b": {"monthly": 60, "count": 20}}
    with pytest.raises(RentUnavailableError):
        asyncio.run(rent.rents_of(places[:1]))


def test_server_start_fetches_rents_ahead(monkeypatch):
    asked = []

    async def fake(places_of_schools):
        asked.extend(places_of_schools())

    monkeypatch.setattr("main.keep_rents_ready", fake)
    with TestClient(app) as started:
        started.get("/api/health")
    assert len(asked) == 38
