# backend/tests/test_kakao_client.py
import httpx
import pytest
from fastapi.testclient import TestClient

import kakao_client
from main import app

client = TestClient(app)
PLACE = {"place_name": "롯데월드", "road_address_name": "올림픽로 240", "x": "127.1", "y": "37.5", "category_name": "여행 > 테마파크"}
ADDRESS = {"address_name": "서울 송파구 잠실동", "x": "127.08", "y": "37.51"}


@pytest.fixture
def kakao(monkeypatch):
    broken = set()

    async def fake(url, query, size):
        if url in broken:
            raise httpx.ConnectError("x")
        return [ADDRESS] if url == kakao_client.KAKAO_ADDRESS_URL else [PLACE]

    monkeypatch.setattr(kakao_client, "_search", fake)
    return broken


def _names():
    return [p["name"] for p in client.get("/api/autocomplete", params={"query": "잠실"}).json()]


def test_address_comes_before_places(kakao):
    assert _names() == ["서울 송파구 잠실동", "롯데월드"]


def test_one_failure_keeps_the_other(kakao):
    kakao.add(kakao_client.KAKAO_ADDRESS_URL)
    assert _names() == ["롯데월드"]


def test_both_failures_return_empty(kakao):
    kakao.update({kakao_client.KAKAO_ADDRESS_URL, kakao_client.KAKAO_KEYWORD_URL})
    assert _names() == []
