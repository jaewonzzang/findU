# backend/tests/test_usage_limit.py
from datetime import date

import pytest
from fastapi.testclient import TestClient

import commute_service
import favorites
import rate_limit
import usage_limit
from main import app

client = TestClient(app, base_url="https://testserver")


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setattr(favorites, "SUPABASE_URL", None)  # 메모리로 센다
    monkeypatch.setattr(rate_limit, "MAX_REQUESTS", 1000)  # 분당 제한과 섞이지 않게

    async def fake_direction(client, **kwargs):
        return 30, "약 30분"

    monkeypatch.setattr(commute_service, "get_direction_duration", fake_direction)


def _search(n, ip="198.51.100.1", **headers):
    return client.post(
        "/api/commute",
        json={"address": f"출발지{n}", "lat": 37.0 + n / 100, "lng": 127.0},
        headers={"X-Vercel-Forwarded-For": ip, "X-Forwarded-For": "76.76.21.21", **headers},
    )


def test_anonymous_limit_then_login_required():
    for n in range(usage_limit.ANON_DAILY_LIMIT):
        assert _search(n).status_code == 200
    res = _search(99)
    assert res.status_code == 429
    assert res.json()["code"] == "login_required"


def test_same_origin_is_fetched_and_counted_every_time():
    # 결과를 저장하지 않으므로 같은 출발지도 매번 새로 부른다
    for _ in range(usage_limit.ANON_DAILY_LIMIT):
        assert _search(1).status_code == 200
    assert _search(1).status_code == 429


def test_global_limit_schedule(monkeypatch):
    monkeypatch.delenv("GLOBAL_DAILY_LIMIT", raising=False)
    assert usage_limit.global_daily_limit(date(2026, 12, 22)) == 100
    assert usage_limit.global_daily_limit(date(2027, 1, 7)) == 100
    assert usage_limit.global_daily_limit(date(2027, 1, 8)) == 35
    assert usage_limit.global_daily_limit(date(2027, 2, 1)) == 50
    monkeypatch.setenv("GLOBAL_DAILY_LIMIT", "7")
    assert usage_limit.global_daily_limit(date(2026, 12, 22)) == 7


def test_users_behind_vercel_are_counted_separately():
    for n in range(usage_limit.ANON_DAILY_LIMIT):
        _search(n)
    assert _search(50).status_code == 429
    assert _search(51, ip="198.51.100.2").status_code == 200


def test_global_limit(monkeypatch):
    monkeypatch.setenv("GLOBAL_DAILY_LIMIT", "2")
    assert _search(1, ip="198.51.100.1").status_code == 200
    assert _search(2, ip="198.51.100.2").status_code == 200
    res = _search(3, ip="198.51.100.3")
    assert res.status_code == 429
    assert res.json()["code"] == "daily_total"


@pytest.mark.anyio
async def test_logged_in_user_has_own_limit(monkeypatch):
    class FakeRequest:
        session = {"user": {"id": 1}}

    monkeypatch.setattr(usage_limit, "USER_DAILY_LIMIT", 5)
    for _ in range(5):
        await usage_limit.consume_search(FakeRequest())
    with pytest.raises(usage_limit.SearchLimitError) as exc:
        await usage_limit.consume_search(FakeRequest())
    assert exc.value.code == "daily_user"


@pytest.fixture
def anyio_backend():
    return "asyncio"


def test_store_failure_still_limits(monkeypatch):
    monkeypatch.setattr(favorites, "SUPABASE_URL", "http://127.0.0.1:1")
    monkeypatch.setattr(favorites, "SUPABASE_SERVICE_ROLE_KEY", "x")
    codes = [_search(n).status_code for n in range(usage_limit.ANON_DAILY_LIMIT + 1)]
    assert codes == [200] * usage_limit.ANON_DAILY_LIMIT + [429]


def test_direct_access_blocked_when_secret_set(monkeypatch):
    monkeypatch.setenv("PROXY_SECRET", "s3cret")
    assert client.get("/api/universities").status_code == 403
    assert client.get("/api/universities", headers={"x-findu-proxy": "wrong"}).status_code == 403
    assert client.get("/api/universities", headers={"x-findu-proxy": "s3cret"}).status_code == 200
    assert client.get("/api/health").status_code == 200
