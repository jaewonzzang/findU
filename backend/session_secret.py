# backend/session_secret.py
"""
로그인 쿠키에 서명하는 비밀 값.

설정이 빠졌을 때 코드에 적힌 기본값을 쓰면, 코드를 본 사람이 남의 로그인 쿠키를 만들 수 있다.
그래서 빠졌으면 켤 때마다 임의의 값을 만든다. 안전하지만 재시작하면 모두 로그아웃된다.
"""

import logging
import os
import secrets

from dotenv import load_dotenv

load_dotenv()

IS_CONFIGURED = bool(os.getenv("SESSION_SECRET"))
SESSION_SECRET = os.getenv("SESSION_SECRET") or secrets.token_hex(32)

if not IS_CONFIGURED:
    logging.getLogger("uvicorn.error").warning("SESSION_SECRET이 없어 임의의 값을 쓴다. 재시작하면 로그인이 풀린다.")
