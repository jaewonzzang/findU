from datetime import datetime

import httpx
import pytest
from fastapi.testclient import TestClient

import rent
from main import app
from rent import Deal, RentUnavailableError, parse_deals, recent_months, summarize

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
    monkeypatch.setenv("DATA_GO_KR_KEY", "a%2Bb%3D%3D")
    yield
    rent._deals.clear()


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


def test_summary_ignores_jeonse_and_big_homes():
    deals = [Deal("a", 20, 1000, m) for m in (50, 60, 70)] + [Deal("a", 20, 20000, 0), Deal("a", 80, 1000, 200)]
    assert summarize(deals)["count"] == 3
    assert summarize(deals)["monthly"][1] == 60


def _fake_http(monkeypatch, handler):
    monkeypatch.setattr(rent, "http_client", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))


def test_endpoint_reads_every_page_and_decodes_key(monkeypatch):
    seen = []

    def handler(request):
        seen.append(request.url.params)
        page = int(request.url.params["pageNo"])
        return httpx.Response(200, text=_xml([("대흥동", 20, "1,000", 50 + page), ("먼동", 20, 100, 1)], total=4))

    async def regions(lat, lng):
        return [("11440", "대흥동")]

    _fake_http(monkeypatch, handler)
    monkeypatch.setattr(rent, "regions_at", regions)
    body = client.get("/api/universities/sogang/rent-check").json()
    assert seen[0]["serviceKey"] == "a+b=="
    assert len(seen) == 6  # 석 달 × 두 쪽. 역 다섯 곳이 같은 구라 한 번만 받는다
    assert body["places"][0]["dongs"] == ["대흥동"]
    assert body["places"][0]["count"] == 6


def test_failure_never_shows_the_key(monkeypatch):
    def handler(request):
        raise httpx.ConnectError(f"failed {request.url}")

    async def regions(lat, lng):
        return [("11440", "대흥동")]

    _fake_http(monkeypatch, handler)
    monkeypatch.setattr(rent, "regions_at", regions)
    res = client.get("/api/universities/sogang/rent-check")
    assert res.status_code == 503
    assert "a%2Bb" not in res.text and "a+b" not in res.text
