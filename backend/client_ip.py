# backend/client_ip.py
"""
요청을 보낸 진짜 사용자의 IP와, 요청이 우리 프론트(Vercel)를 거쳐 왔는지를 판단한다.

Railway는 X-Forwarded-For를 자기에게 접속한 쪽(Vercel 서버) 주소로 덮어쓴다.
그래서 Vercel이 따로 붙이는 X-Vercel-Forwarded-For를 봐야 사용자 IP를 알 수 있다.
이 헤더는 Railway 주소로 직접 부르면 꾸며낼 수 있으므로, PROXY_SECRET을 아는 요청만 받는다.
"""

import hmac
import os

from fastapi import Request

PROXY_SECRET_HEADER = "x-findu-proxy"
# 플랫폼 헬스체크는 Vercel을 거치지 않는다.
OPEN_PATHS = {"/", "/api/health"}


def proxy_secret() -> str:
    # 붙여넣다 딸려 온 줄바꿈이나 빈칸 때문에 사이트가 막히지 않게 한다.
    return os.getenv("PROXY_SECRET", "").strip()


def proxy_header_state(request: Request) -> str:
    """Vercel이 보낸 비밀번호가 'missing' | 'mismatch' | 'ok' 중 무엇인지. 막혔을 때 원인을 찾는 데 쓴다."""
    given = request.headers.get(PROXY_SECRET_HEADER, "").strip()
    # 변수가 없으면 "$PROXY_SECRET"이라는 글자가 그대로 올 수 있다.
    if not given or given.startswith("$"):
        return "missing"
    return "ok" if hmac.compare_digest(given.encode(), proxy_secret().encode()) else "mismatch"


def is_allowed_origin_request(request: Request) -> bool:
    """PROXY_SECRET이 설정돼 있으면, 같은 값을 가진 요청(=Vercel 경유)만 통과시킨다."""
    if not proxy_secret() or request.method == "OPTIONS" or request.url.path in OPEN_PATHS:
        return True
    return proxy_header_state(request) == "ok"


def client_ip(request: Request) -> str:
    for header in ("x-vercel-forwarded-for", "x-forwarded-for"):
        value = request.headers.get(header)
        if value:
            return value.split(",")[0].strip()
    return request.client.host if request.client else "unknown"
