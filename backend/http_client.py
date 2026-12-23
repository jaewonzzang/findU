# backend/http_client.py
"""
외부 API용 공용 HTTP 연결.

요청마다 새로 연결하면 매번 TCP와 TLS 왕복이 붙어 한 번에 1초 가까이 걸린다.
연결을 열어 두고 다시 써서 한 번의 왕복으로 끝낸다.
"""

import asyncio
from weakref import WeakKeyDictionary

import httpx

# 연결은 만든 이벤트 루프에서만 쓸 수 있다. 서버는 루프가 하나고, 테스트는 여러 개다.
_clients: WeakKeyDictionary = WeakKeyDictionary()


def http_client() -> httpx.AsyncClient:
    loop = asyncio.get_running_loop()
    if loop not in _clients:
        _clients[loop] = httpx.AsyncClient(
            timeout=5.0,
            limits=httpx.Limits(max_keepalive_connections=20, keepalive_expiry=120),
        )
    return _clients[loop]
