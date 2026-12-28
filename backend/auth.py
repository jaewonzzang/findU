# backend/auth.py
import logging
import os
import secrets
from collections.abc import Callable
from dataclasses import dataclass

import httpx
from dotenv import load_dotenv
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import RedirectResponse

from http_client import http_client

load_dotenv()

logger = logging.getLogger("uvicorn.error")

router = APIRouter(prefix="/api/auth")

KAKAO_REST_API_KEY = os.getenv("KAKAO_REST_API_KEY")
KAKAO_CLIENT_SECRET = os.getenv("KAKAO_CLIENT_SECRET")  # 콘솔에서 활성화한 경우만
KAKAO_REDIRECT_URI = os.getenv(
    "KAKAO_REDIRECT_URI", "http://localhost:8000/api/auth/kakao/callback"
)
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")

GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET")
# /api는 프론트 주소로도 열리므로(Vercel, 로컬은 Vite) 따로 정하지 않으면 그 주소를 쓴다.
GOOGLE_REDIRECT_URI = os.getenv("GOOGLE_REDIRECT_URI") or f"{FRONTEND_URL.rstrip('/')}/api/auth/google/callback"

# 지도용 NAVER_CLIENT_ID(네이버클라우드)와는 다른 키다. 네이버 개발자센터에서 받는다.
NAVER_LOGIN_CLIENT_ID = os.getenv("NAVER_LOGIN_CLIENT_ID")
NAVER_LOGIN_CLIENT_SECRET = os.getenv("NAVER_LOGIN_CLIENT_SECRET")
NAVER_LOGIN_REDIRECT_URI = os.getenv("NAVER_LOGIN_REDIRECT_URI") or f"{FRONTEND_URL.rstrip('/')}/api/auth/naver/callback"


@dataclass(frozen=True)
class Provider:
    name: str
    client_id: str | None
    client_secret: str | None
    redirect_uri: str
    authorize_url: str
    token_url: str
    userinfo_url: str
    scope: str | None
    read_user: Callable[[dict], dict]
    state_in_token: bool = False  # 토큰을 받을 때도 state를 보내야 하는 곳


def _kakao_user(profile: dict) -> dict:
    kakao_profile = (profile.get("kakao_account") or {}).get("profile") or {}
    return {
        "id": profile["id"],
        "nickname": kakao_profile.get("nickname", ""),
        "profile_image": (kakao_profile.get("profile_image_url") or "").replace("http://", "https://", 1),
    }


def _google_user(profile: dict) -> dict:
    # 카카오 회원 번호와 섞이지 않게 앞에 google:을 붙인다.
    return {
        "id": f"google:{profile['sub']}",
        "nickname": profile.get("name", ""),
        "profile_image": profile.get("picture", ""),
    }


def _naver_user(profile: dict) -> dict:
    user = profile["response"]
    return {
        "id": f"naver:{user['id']}",
        "nickname": user.get("nickname", ""),
        "profile_image": user.get("profile_image", ""),
    }


KAKAO = Provider(
    name="kakao",
    client_id=KAKAO_REST_API_KEY,
    client_secret=KAKAO_CLIENT_SECRET,
    redirect_uri=KAKAO_REDIRECT_URI,
    authorize_url="https://kauth.kakao.com/oauth/authorize",
    token_url="https://kauth.kakao.com/oauth/token",
    userinfo_url="https://kapi.kakao.com/v2/user/me",
    scope=None,  # 카카오 콘솔의 동의항목을 따른다
    read_user=_kakao_user,
)
GOOGLE = Provider(
    name="google",
    client_id=GOOGLE_CLIENT_ID,
    client_secret=GOOGLE_CLIENT_SECRET,
    redirect_uri=GOOGLE_REDIRECT_URI,
    authorize_url="https://accounts.google.com/o/oauth2/v2/auth",
    token_url="https://oauth2.googleapis.com/token",
    userinfo_url="https://openidconnect.googleapis.com/v1/userinfo",
    scope="openid profile",  # 이름과 사진만. 이메일은 받지 않는다
    read_user=_google_user,
)
NAVER = Provider(
    name="naver",
    client_id=NAVER_LOGIN_CLIENT_ID,
    client_secret=NAVER_LOGIN_CLIENT_SECRET,
    redirect_uri=NAVER_LOGIN_REDIRECT_URI,
    authorize_url="https://nid.naver.com/oauth2.0/authorize",
    token_url="https://nid.naver.com/oauth2.0/token",
    userinfo_url="https://openapi.naver.com/v1/nid/me",
    scope=None,  # 네이버 개발자센터에서 고른 제공 정보를 따른다
    read_user=_naver_user,
    state_in_token=True,
)


def _start(request: Request, provider: Provider) -> RedirectResponse:
    """로그인 시작: 동의 화면으로 보낸다."""
    if not provider.client_id:
        raise HTTPException(status_code=503, detail="아직 쓸 수 없는 로그인 방법이에요.")

    state = secrets.token_urlsafe(16)
    request.session["oauth_state"] = f"{provider.name}:{state}"
    params = {
        "client_id": provider.client_id,
        "redirect_uri": provider.redirect_uri,
        "response_type": "code",
        "state": state,
    }
    if provider.scope:
        params["scope"] = provider.scope
    return RedirectResponse(f"{provider.authorize_url}?{httpx.QueryParams(params)}")


async def _finish(
    request: Request, provider: Provider, code: str | None, state: str | None, error: str | None
) -> RedirectResponse:
    """돌아온 코드를 토큰으로 바꾸고, 사용자 정보를 세션에 담아 프론트로 보낸다."""
    failed = RedirectResponse(f"{FRONTEND_URL}?login=failed")
    if error or not code:
        logger.error(f"{provider.name} OAuth error: {error}")
        return failed

    saved_state = request.session.pop("oauth_state", None)
    if not state or saved_state != f"{provider.name}:{state}":
        logger.error(f"{provider.name} OAuth state mismatch")
        return failed

    token_data = {
        "grant_type": "authorization_code",
        "client_id": provider.client_id,
        "redirect_uri": provider.redirect_uri,
        "code": code,
    }
    if provider.client_secret:
        token_data["client_secret"] = provider.client_secret
    if provider.state_in_token:
        token_data["state"] = state

    try:
        token_res = await http_client().post(provider.token_url, data=token_data)
        token_res.raise_for_status()
        access_token = token_res.json()["access_token"]
        user_res = await http_client().get(
            provider.userinfo_url, headers={"Authorization": f"Bearer {access_token}"}
        )
        user_res.raise_for_status()
        user = provider.read_user(user_res.json())
    except (httpx.HTTPError, KeyError, ValueError) as e:
        logger.error(f"{provider.name} token/userinfo failed: {e}")
        return failed

    request.session["user"] = user
    return RedirectResponse(FRONTEND_URL)


@router.get("/providers")
def providers() -> list[str]:
    """지금 쓸 수 있는 로그인 방법. 키가 없는 곳의 버튼은 화면에 나오지 않는다."""
    return [p.name for p in (KAKAO, NAVER, GOOGLE) if p.client_id and (p is KAKAO or p.client_secret)]


@router.get("/kakao/login")
def kakao_login(request: Request):
    return _start(request, KAKAO)


@router.get("/kakao/callback")
async def kakao_callback(
    request: Request, code: str | None = None, state: str | None = None, error: str | None = None
):
    return await _finish(request, KAKAO, code, state, error)


@router.get("/google/login")
def google_login(request: Request):
    return _start(request, GOOGLE)


@router.get("/google/callback")
async def google_callback(
    request: Request, code: str | None = None, state: str | None = None, error: str | None = None
):
    return await _finish(request, GOOGLE, code, state, error)


@router.get("/naver/login")
def naver_login(request: Request):
    return _start(request, NAVER)


@router.get("/naver/callback")
async def naver_callback(
    request: Request, code: str | None = None, state: str | None = None, error: str | None = None
):
    return await _finish(request, NAVER, code, state, error)


@router.get("/me")
def me(request: Request):
    """현재 로그인한 사용자 반환. 미로그인 시 401."""
    user = request.session.get("user")
    if not user:
        raise HTTPException(status_code=401, detail="Not logged in")
    return user


@router.post("/logout")
def logout(request: Request):
    request.session.clear()
    return {"ok": True}
