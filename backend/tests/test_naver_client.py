# backend/tests/test_naver_client.py
import asyncio

import pytest

import naver_client
from naver_client import AddressNotFoundError, get_geocode


class StubResponse:
    def __init__(self, payload, status_code=200):
        self._payload = payload
        self.status_code = status_code
        self.text = ""

    def raise_for_status(self):
        if self.status_code >= 400:
            raise Exception(f"HTTP {self.status_code}")

    def json(self):
        return self._payload


class StubClient:
    def __init__(self, payload, status_code=200):
        self._response = StubResponse(payload, status_code)

    async def get(self, *args, **kwargs):
        return self._response


@pytest.fixture(autouse=True)
def naver_keys(monkeypatch):
    monkeypatch.setattr(naver_client, "NAVER_CLIENT_ID", "test-id")
    monkeypatch.setattr(naver_client, "NAVER_CLIENT_SECRET", "test-secret")


def test_geocode_returns_lat_lng():
    client = StubClient({"addresses": [{"y": "37.5665", "x": "126.9780"}]})
    result = asyncio.run(get_geocode(client, "서울시청"))
    assert result == (37.5665, 126.9780)


def test_geocode_no_match_raises_address_not_found():
    client = StubClient({"addresses": []})
    with pytest.raises(AddressNotFoundError):
        asyncio.run(get_geocode(client, "존재하지않는주소12345"))


def test_geocode_http_error_falls_back_to_none():
    client = StubClient({}, status_code=500)
    assert asyncio.run(get_geocode(client, "서울시청")) is None


def test_geocode_missing_keys_returns_none(monkeypatch):
    monkeypatch.setattr(naver_client, "NAVER_CLIENT_SECRET", None)
    client = StubClient({"addresses": [{"y": "37.5", "x": "127.0"}]})
    assert asyncio.run(get_geocode(client, "서울시청")) is None
