import asyncio
import json
from datetime import datetime

import httpx
import pytest

import update_rents
from transit.table import commutes_from, neighborhoods_near, station_list
from universities import UNIVERSITIES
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
    monkeypatch.setenv("DATA_GO_KR_KEY", "a%2Bb%3D%3D")
    monkeypatch.setattr(update_rents, "RETRY_SECONDS", 0)
    yield
    update_rents._deals.clear()


def test_parses_amounts_with_commas():
    deals, total = parse_deals(_xml([("대흥동", "29.7", " 1,000", "65")]), "excluUseAr")
    assert deals == [Deal("대흥동", 29.7, 1000, 65)]
    assert total == 1


def test_key_error_is_reported():
    body = (
        "<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg>"
        "<returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg></cmmMsgHeader></OpenAPI_ServiceResponse>"
    )
    with pytest.raises(RentUnavailableError, match="NOT_REGISTERED"):
        parse_deals(body, "excluUseAr")


def test_recent_months_cross_new_year():
    assert recent_months(datetime(2027, 1, 5)) == ["202610", "202611", "202612"]
    assert recent_months(datetime(2026, 12, 23)) == ["202609", "202610", "202611"]


def test_typical_rent_ignores_jeonse_big_homes_and_big_deposits():
    rooms = [Deal("a", 20, 1000, m) for m in (50, 55, 58, 60, 62, 62, 63, 65, 70, 90)]
    others = [Deal("a", 20, 20000, 0), Deal("a", 80, 1000, 200), Deal("a", 20, 9000, 10)]
    assert typical_rent(rooms + others) == {"monthly": 61.7, "count": 10, "per_pyeong": 10.2}


def test_too_few_deals_give_no_rent():
    assert typical_rent([Deal("a", 20, 1000, 60)] * 9) is None


def _fake_http(monkeypatch, handler):
    monkeypatch.setattr(update_rents, "http_client", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))


DAEHEUNG = {("11440", "대흥동")}


def test_reads_every_page_once_and_decodes_key(monkeypatch):
    seen = []

    def handler(request):
        seen.append(request.url.params)
        page = int(request.url.params["pageNo"])
        return httpx.Response(200, text=_xml([("대흥동", 20, "1,000", 50 + page)] * 2 + [("먼동", 20, 100, 1)], total=6))

    async def twice():
        await update_rents.rent_in(DAEHEUNG)
        return await update_rents.rent_in(DAEHEUNG)

    _fake_http(monkeypatch, handler)
    assert asyncio.run(twice()) == {"monthly": 51.5, "count": 24, "per_pyeong": 8.5}
    assert seen[0]["serviceKey"] == "a+b=="
    assert len(seen) == 18  # 세 자료 × 석 달 × 두 쪽. 같은 구는 다시 받지 않는다


def test_failure_never_shows_the_key(monkeypatch):
    def handler(request):
        raise httpx.ConnectError(f"failed {request.url}")

    _fake_http(monkeypatch, handler)
    with pytest.raises(RentUnavailableError) as failure:
        asyncio.run(update_rents.rent_in(DAEHEUNG))
    assert str(failure.value) == "ConnectError"


def test_slow_answer_is_asked_again(monkeypatch):
    calls = []

    def handler(request):
        calls.append(1)
        if len(calls) == 1:
            raise httpx.ReadTimeout("slow")
        return httpx.Response(200, text=_xml([("대흥동", 20, 1000, 60)] * 10))

    _fake_http(monkeypatch, handler)
    assert asyncio.run(update_rents.rent_in(DAEHEUNG))["monthly"] == 60


@pytest.mark.parametrize("rent, saved", [({"monthly": 60, "count": 20, "per_pyeong": None}, True), (None, False)])
def test_saves_only_when_most_places_have_rent(monkeypatch, tmp_path, rent, saved):
    file = tmp_path / "rents.json"
    file.write_text('{"months": [], "monthly": {"a": 1, "b": 2}}')

    async def fake(dongs):
        return rent

    monkeypatch.setattr(update_rents, "RENTS_FILE", file)
    monkeypatch.setattr(update_rents, "rent_in", fake)
    if saved:
        asyncio.run(update_rents.main())
        assert set(json.loads(file.read_text(encoding="utf-8"))["monthly"].values()) == {60}
    else:
        with pytest.raises(SystemExit):
            asyncio.run(update_rents.main())
        assert json.loads(file.read_text(encoding="utf-8"))["monthly"] == {"a": 1, "b": 2}


def test_too_many_requests_is_asked_again(monkeypatch):
    calls = []

    def handler(request):
        calls.append(1)
        return httpx.Response(429) if len(calls) == 1 else httpx.Response(200, text=_xml([("대흥동", 20, 1000, 60)] * 10))

    _fake_http(monkeypatch, handler)
    assert asyncio.run(update_rents.rent_in(DAEHEUNG))["monthly"] == 60


def test_every_station_within_40_minutes_has_its_dongs():
    dongs = json.loads(update_rents.DONGS_FILE.read_text(encoding="utf-8"))
    for s in station_list():
        if min(c.minutes for c in commutes_from(s["lat"], s["lng"]).values()) <= 40:
            assert dongs[f"{s['name']}-{s['lines'][0]}"], s["name"]
    for uni in UNIVERSITIES:
        for n in neighborhoods_near(uni["id"]):
            assert dongs[n["id"]], n["id"]


def test_dongs_use_current_district_codes():
    dongs = json.loads(update_rents.DONGS_FILE.read_text(encoding="utf-8"))
    used = {district for pairs in dongs.values() for district, _ in pairs}
    assert not used & {"28110", "28140", "28260", "41190", "41590"}


def test_counts_multi_family_homes_and_villages(monkeypatch):
    def handler(request):
        # 단독·다가구는 면적 항목 이름이 다르고, 읍은 리까지 적혀 온다.
        body = _xml([("초월읍 쌍동리", 20, 500, 40)] * 4).replace("excluUseAr", "totalFloorAr")
        return httpx.Response(200, text=body if "SHRent" in request.url.path else _xml([]))

    _fake_http(monkeypatch, handler)
    assert asyncio.run(update_rents.rent_in({("41610", "초월읍")})) == {"monthly": 40, "count": 12, "per_pyeong": None}
