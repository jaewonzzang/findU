# backend/tests/test_auth.py
from dataclasses import replace
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

import auth
from main import app

KAKAO_PROFILE = {"id": 123, "kakao_account": {"profile": {"nickname": "재원", "profile_image_url": "http://k/a.jpg"}}}
GOOGLE_PROFILE = {"sub": "110248495921238986420", "name": "Jaewon", "picture": "https://g/a.jpg"}

NAVER_PROFILE = {"resultcode": "00", "message": "success", "response": {"id": "aBc-1_x", "nickname": "재원", "profile_image": "https://n/a.jpg"}}
PROFILES = {"kapi.kakao.com": KAKAO_PROFILE, "openidconnect.googleapis.com": GOOGLE_PROFILE, "openapi.naver.com": NAVER_PROFILE}


@pytest.fixture
def client(monkeypatch):
    def handler(request):
        if request.url.path.endswith("token"):
            sent = parse_qs(request.content.decode())
            if ("state" in sent) != ("naver" in request.url.host):  # 네이버만 state를 다시 받는다
                return httpx.Response(200, json={"error": "invalid_request"})
            return httpx.Response(200, json={"access_token": "t"})
        return httpx.Response(200, json=PROFILES[request.url.host])

    monkeypatch.setattr(auth, "http_client", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    for name in ("KAKAO", "NAVER", "GOOGLE"):
        monkeypatch.setattr(auth, name, replace(getattr(auth, name), client_id="id", client_secret="s"))
    return TestClient(app, base_url="https://testserver", follow_redirects=False)


def _start(client, provider):
    query = parse_qs(urlparse(client.get(f"/api/auth/{provider}/login").headers["location"]).query)
    return query["state"][0], query


@pytest.mark.parametrize(
    "provider, user_id",
    [("kakao", 123), ("google", "google:110248495921238986420"), ("naver", "naver:aBc-1_x")],
)
def test_login_round_trip(client, provider, user_id):
    state, _ = _start(client, provider)
    res = client.get(f"/api/auth/{provider}/callback", params={"code": "c", "state": state})
    assert res.headers["location"] == auth.FRONTEND_URL
    me = client.get("/api/auth/me").json()
    assert me["id"] == user_id
    assert me["profile_image"].startswith("https://")


def test_google_asks_only_for_name_and_photo(client):
    _, query = _start(client, "google")
    assert query["scope"] == ["openid profile"]
    assert query["redirect_uri"][0].endswith("/api/auth/google/callback")


def test_state_of_another_provider_is_refused(client):
    state, _ = _start(client, "kakao")
    res = client.get("/api/auth/google/callback", params={"code": "c", "state": state})
    assert res.headers["location"].endswith("?login=failed")
    assert client.get("/api/auth/me").status_code == 401


def test_provider_without_keys_is_hidden(client, monkeypatch):
    assert client.get("/api/auth/providers").json() == ["kakao", "naver", "google"]
    monkeypatch.setattr(auth, "GOOGLE", replace(auth.GOOGLE, client_id=None))
    assert client.get("/api/auth/providers").json() == ["kakao", "naver"]
    assert client.get("/api/auth/google/login").status_code == 503
