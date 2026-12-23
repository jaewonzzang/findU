import asyncio
import json
from datetime import datetime

import httpx
import pytest

import update_rents
from update_rents import Deal, RentUnavailableError, parse_deals, recent_months, typical_rent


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
    update_rents._deals.clear()
    update_rents._dongs.clear()
    monkeypatch.setenv("DATA_GO_KR_KEY", "a%2Bb%3D%3D")
    yield
    update_rents._deals.clear()
    update_rents._dongs.clear()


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
    monkeypatch.setattr(update_rents, "http_client", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))


def _answer(monkeypatch, handler):
    async def regions(lat, lng):
        return [("11440", "대흥동")]

    _fake_http(monkeypatch, handler)
    monkeypatch.setattr(update_rents, "regions_at", regions)


def test_reads_every_page_once_and_decodes_key(monkeypatch):
    seen = []

    def handler(request):
        seen.append(request.url.params)
        page = int(request.url.params["pageNo"])
        return httpx.Response(200, text=_xml([("대흥동", 20, "1,000", 50 + page)] * 2 + [("먼동", 20, 100, 1)], total=6))

    async def twice():
        await update_rents.rent_around(37.5, 126.9)
        return await update_rents.rent_around(37.6, 126.9)

    _answer(monkeypatch, handler)
    assert asyncio.run(twice()) == {"monthly": 50, "count": 12}
    assert seen[0]["serviceKey"] == "a+b=="
    assert len(seen) == 6  # 석 달 × 두 쪽. 같은 구는 다시 받지 않는다


def test_failure_never_shows_the_key(monkeypatch):
    def handler(request):
        raise httpx.ConnectError(f"failed {request.url}")

    _answer(monkeypatch, handler)
    with pytest.raises(RentUnavailableError) as failure:
        asyncio.run(update_rents.rent_around(37.5, 126.9))
    assert str(failure.value) == "ConnectError"


def test_slow_answer_is_asked_again(monkeypatch):
    calls = []

    def handler(request):
        calls.append(1)
        if len(calls) == 1:
            raise httpx.ReadTimeout("slow")
        return httpx.Response(200, text=_xml([("대흥동", 20, 1000, 60)] * 10))

    _answer(monkeypatch, handler)
    assert asyncio.run(update_rents.rent_around(37.5, 126.9))["monthly"] == 60


@pytest.mark.parametrize("rent, saved", [({"monthly": 60, "count": 20}, True), (None, False)])
def test_saves_only_when_most_places_have_rent(monkeypatch, tmp_path, rent, saved):
    file = tmp_path / "rents.json"
    file.write_text('{"months": [], "monthly": {"a": 1, "b": 2}}')

    async def around(lat, lng):
        return rent

    monkeypatch.setattr(update_rents, "RENTS_FILE", file)
    monkeypatch.setattr(update_rents, "rent_around", around)
    if saved:
        asyncio.run(update_rents.main())
        assert set(json.loads(file.read_text())["monthly"].values()) == {60}
    else:
        with pytest.raises(SystemExit):
            asyncio.run(update_rents.main())
        assert json.loads(file.read_text())["monthly"] == {"a": 1, "b": 2}
