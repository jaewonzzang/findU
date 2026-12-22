# backend/usage_limit.py
"""
하루 검색 횟수 제한 (한국 시간 자정에 초기화).

통학 시간은 직접 계산하므로 검색에 외부 길찾기 비용이 들지 않는다.
사람별 한도는 로그인을 유도하고 대량 수집을 막기 위한 것이고,
전체 한도는 공격이나 오류로 폭주할 때 지오코딩 호출을 멈추는 안전장치다.

횟수는 Supabase에 저장해 재배포 뒤에도 남긴다. Supabase가 응답하지 않으면
서버 메모리로 세서, 저장소 장애가 무제한 호출이나 서비스 중단으로 번지지 않게 한다.
"""

import hashlib
import hmac
import logging
import os
from collections import defaultdict
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import Request

import favorites
from client_ip import client_ip

logger = logging.getLogger("uvicorn.error")

ANON_DAILY_LIMIT = int(os.getenv("ANON_DAILY_LIMIT", "3"))
USER_DAILY_LIMIT = int(os.getenv("USER_DAILY_LIMIT", "20"))

# 하루 전체 한도. 평소에는 닿지 않을 만큼 넉넉하게 둔다.
DEFAULT_GLOBAL_LIMIT = 3000

_KST = timezone(timedelta(hours=9))
_GLOBAL = "all"
_memory: dict[tuple[str, str], int] = defaultdict(int)


class SearchLimitError(Exception):
    def __init__(self, code: str, detail: str):
        super().__init__(detail)
        self.code = code
        self.detail = detail


def global_daily_limit() -> int:
    return int(os.getenv("GLOBAL_DAILY_LIMIT") or DEFAULT_GLOBAL_LIMIT)


def _subject(kind: str, value: str) -> str:
    """IP와 회원 번호를 그대로 저장하지 않는다."""
    key = os.getenv("SESSION_SECRET", "dev-insecure-change-me").encode()
    return f"{kind}:{hmac.new(key, value.encode(), hashlib.sha256).hexdigest()[:32]}"


def _consume_in_memory(subject: str, limit: int) -> str:
    today = datetime.now(_KST).date().isoformat()
    for key in [k for k in _memory if k[0] != today]:
        del _memory[key]
    if _memory[(today, subject)] >= limit:
        return "subject"
    if _memory[(today, _GLOBAL)] >= global_daily_limit():
        return "global"
    _memory[(today, subject)] += 1
    _memory[(today, _GLOBAL)] += 1
    return "ok"


async def _consume(subject: str, limit: int) -> str:
    """횟수를 1 쓴다. 'ok' | 'subject'(본인 한도) | 'global'(전체 한도)."""
    url, key = favorites.SUPABASE_URL, favorites.SUPABASE_SERVICE_ROLE_KEY
    if not url or not key:
        return _consume_in_memory(subject, limit)
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            res = await client.post(
                f"{url}/rest/v1/rpc/consume_search",
                headers={"apikey": key, "Authorization": f"Bearer {key}"},
                json={
                    "p_subject": subject,
                    "p_subject_limit": limit,
                    "p_global_limit": global_daily_limit(),
                },
            )
            res.raise_for_status()
            result = res.json()
        if result in ("ok", "subject", "global"):
            return result
        logger.error(f"Unexpected consume_search result: {result!r}")
    except (httpx.HTTPError, ValueError) as e:
        logger.error(f"Usage store unavailable, counting in memory: {e}")
    return _consume_in_memory(subject, limit)


def request_subject(request: Request) -> str:
    user = request.session.get("user")
    return _subject("user", str(user["id"])) if user else _subject("ip", client_ip(request))


async def consume_search(request: Request) -> None:
    """계산 직전에 부른다. 한도를 넘으면 SearchLimitError."""
    user = request.session.get("user")
    result = await _consume(request_subject(request), USER_DAILY_LIMIT if user else ANON_DAILY_LIMIT)

    if result == "global":
        raise SearchLimitError("daily_total", "오늘 준비한 검색이 모두 끝났어요. 내일 다시 이용해 주세요.")
    if result == "subject" and user:
        raise SearchLimitError(
            "daily_user", f"오늘 검색 {USER_DAILY_LIMIT}번을 모두 썼어요. 내일 다시 검색할 수 있어요."
        )
    if result == "subject":
        raise SearchLimitError(
            "login_required",
            f"로그인 없이는 하루 {ANON_DAILY_LIMIT}번까지 검색할 수 있어요. "
            f"로그인하면 {USER_DAILY_LIMIT}번까지 가능해요.",
        )
