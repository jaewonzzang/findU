# backend/tests/test_report_interest.py
import httpx
import pytest
from fastapi.testclient import TestClient

import report_interest
from main import app

client = TestClient(app)


@pytest.fixture
def posts(monkeypatch):
    sent = []

    async def fake_post(path, json, prefer=""):
        sent.append((path, json))

    monkeypatch.setattr(report_interest, "_post", fake_post)
    return sent


def test_open_records_hashed_visitor(posts):
    res = client.post("/api/report/open", headers={"X-Vercel-Forwarded-For": "198.51.100.7"})
    assert res.status_code == 204
    path, body = posts[0]
    assert path == "rpc/record_event"
    assert body["p_event"] == "report_open"
    assert "198.51.100.7" not in body["p_subject"]


def test_signup_saves_email_and_price(posts):
    res = client.post("/api/report/signup", json={"email": "Student@Example.com", "agreed": True})
    assert res.status_code == 204
    assert posts[0] == ("report_signups", {"email": "student@example.com", "price_shown": 4900})
    assert posts[1][1]["p_event"] == "report_signup"


@pytest.mark.parametrize(
    "body",
    [{"email": "a@b.com", "agreed": False}, {"email": "a@b.com"}, {"email": "not-an-email", "agreed": True}],
)
def test_signup_needs_consent_and_valid_email(posts, body):
    assert client.post("/api/report/signup", json=body).status_code == 422
    assert posts == []


def test_signup_reports_storage_failure(monkeypatch):
    async def broken(*args, **kwargs):
        raise httpx.ConnectError("down")

    monkeypatch.setattr(report_interest, "_post", broken)
    assert client.post("/api/report/signup", json={"email": "a@b.com", "agreed": True}).status_code == 502
    assert client.post("/api/report/open").status_code == 204  # 집계 실패는 드러내지 않는다
