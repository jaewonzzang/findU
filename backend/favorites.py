# backend/favorites.py
"""
로그인 사용자의 저장 주소 / 관심 대학.
저장소는 Supabase Postgres — 백엔드가 service role 키로 PostgREST REST API를 직접 호출한다.
(클라이언트 라이브러리 없이 httpx 재사용. 테이블은 RLS로 잠겨 있어 service role만 접근 가능.)
"""

import os

import httpx
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from http_client import http_client
from universities import UNIVERSITIES

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

_UNIVERSITY_IDS = {u["id"] for u in UNIVERSITIES}

router = APIRouter(prefix="/api/me")


def current_user_id(request: Request) -> str:
    user = request.session.get("user")
    if not user:
        raise HTTPException(status_code=401, detail="로그인이 만료됐습니다. 다시 로그인해 주세요.")
    return str(user["id"])  # 카카오는 숫자, 구글과 네이버는 "google:", "naver:"로 시작


async def _sb(method: str, table: str, params: dict, json: dict | list | None = None) -> list:
    """Supabase PostgREST 호출. 항상 row 리스트를 반환."""
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        raise HTTPException(status_code=503, detail="즐겨찾기 저장소가 설정되지 않았습니다.")

    headers = {
        "apikey": SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
        "Prefer": "return=representation,resolution=merge-duplicates",
    }
    try:
        res = await http_client().request(
            method, f"{SUPABASE_URL}/rest/v1/{table}", params=params, json=json, headers=headers
        )
        res.raise_for_status()
        return res.json() if res.content else []
    except (httpx.HTTPStatusError, httpx.RequestError) as e:
        raise HTTPException(status_code=502, detail="즐겨찾기 저장소 요청을 처리하지 못했습니다.") from e


class SavedAddressIn(BaseModel):
    address: str = Field(max_length=200)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)


@router.get("/addresses")
async def list_addresses(user_id: str = Depends(current_user_id)):
    return await _sb(
        "GET",
        "saved_addresses",
        {
            "kakao_user_id": f"eq.{user_id}",
            "select": "id,address,lat,lng",
            "order": "created_at.desc",
        },
    )


@router.post("/addresses")
async def save_address(body: SavedAddressIn, user_id: str = Depends(current_user_id)):
    address = body.address.strip()
    if not address:
        raise HTTPException(status_code=422, detail="주소를 입력해 주세요.")
    rows = await _sb(
        "POST",
        "saved_addresses",
        {"on_conflict": "kakao_user_id,address", "select": "id,address,lat,lng"},
        json={"kakao_user_id": user_id, "address": address, "lat": body.lat, "lng": body.lng},
    )
    return rows[0] if rows else {}


@router.delete("/addresses")
async def delete_all_addresses(user_id: str = Depends(current_user_id)):
    await _sb("DELETE", "saved_addresses", {"kakao_user_id": f"eq.{user_id}"})
    return {"ok": True}


@router.delete("/addresses/{address_id}")
async def delete_address(address_id: int, user_id: str = Depends(current_user_id)):
    await _sb(
        "DELETE",
        "saved_addresses",
        {"id": f"eq.{address_id}", "kakao_user_id": f"eq.{user_id}"},
    )
    return {"ok": True}


@router.get("/universities")
async def list_favorite_universities(user_id: str = Depends(current_user_id)):
    rows = await _sb(
        "GET",
        "favorite_universities",
        {"kakao_user_id": f"eq.{user_id}", "select": "university_id"},
    )
    return [row["university_id"] for row in rows]


@router.put("/universities/{university_id}")
async def add_favorite_university(university_id: str, user_id: str = Depends(current_user_id)):
    if university_id not in _UNIVERSITY_IDS:
        raise HTTPException(status_code=404, detail="지원하지 않는 대학입니다.")
    await _sb(
        "POST",
        "favorite_universities",
        {"on_conflict": "kakao_user_id,university_id", "select": "university_id"},
        json={"kakao_user_id": user_id, "university_id": university_id},
    )
    return {"ok": True}


@router.delete("/universities/{university_id}")
async def remove_favorite_university(university_id: str, user_id: str = Depends(current_user_id)):
    await _sb(
        "DELETE",
        "favorite_universities",
        {"university_id": f"eq.{university_id}", "kakao_user_id": f"eq.{user_id}"},
    )
    return {"ok": True}
