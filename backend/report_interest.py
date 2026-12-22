# backend/report_interest.py
"""
아직 만들지 않은 유료 리포트를 살 사람이 있는지 확인한다. 결제는 받지 않는다.

하루에 몇 명이 검색했고(search), 리포트를 눌러 봤고(report_open),
알림을 신청했는지(report_signup)를 센다. 이메일은 동의한 사람만 저장한다.
"""

import logging
from typing import Literal

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, Field

import favorites
from rate_limit import interest_rate_limit
from usage_limit import request_subject

logger = logging.getLogger("uvicorn.error")

REPORT_PRICE = 4900

router = APIRouter(prefix="/api/report", dependencies=[Depends(interest_rate_limit)])


async def _post(path: str, json: dict, prefer: str = "return=minimal") -> None:
    url, key = favorites.SUPABASE_URL, favorites.SUPABASE_SERVICE_ROLE_KEY
    if not url or not key:
        raise httpx.ConnectError("Supabase is not configured")
    async with httpx.AsyncClient(timeout=3.0) as client:
        res = await client.post(
            f"{url}/rest/v1/{path}",
            headers={"apikey": key, "Authorization": f"Bearer {key}", "Prefer": prefer},
            json=json,
        )
        res.raise_for_status()


async def record_event(event: str, subject: str) -> None:
    """집계가 실패해도 서비스는 그대로 돌아가야 하므로 로그만 남긴다."""
    try:
        await _post("rpc/record_event", {"p_event": event, "p_subject": subject})
    except httpx.HTTPError as e:
        logger.error(f"Failed to record {event}: {e}")


class Signup(BaseModel):
    email: str = Field(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    agreed: Literal[True]


@router.post("/open", status_code=204)
async def report_opened(request: Request, tasks: BackgroundTasks):
    tasks.add_task(record_event, "report_open", request_subject(request))


@router.post("/signup", status_code=204)
async def report_signup(body: Signup, request: Request, tasks: BackgroundTasks):
    try:
        await _post(
            "report_signups",
            {"email": body.email.lower(), "price_shown": REPORT_PRICE},
            prefer="return=minimal,resolution=ignore-duplicates",
        )
    except httpx.HTTPError as e:
        logger.error(f"Failed to save signup: {type(e).__name__}")
        raise HTTPException(status_code=502, detail="신청을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.") from e
    tasks.add_task(record_event, "report_signup", request_subject(request))
