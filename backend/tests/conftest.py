# backend/tests/conftest.py
import os
import sys

# 백엔드 모듈이 패키지가 아니므로 backend/ 를 import 경로에 추가
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# 로컬 .env의 진짜 키로 실제 Supabase에 검색 횟수를 쌓지 않게, CI처럼 .env 없이 돌린다.
os.environ["PYTHON_DOTENV_DISABLED"] = "1"

import pytest

import rate_limit
import usage_limit


@pytest.fixture(autouse=True)
def reset_rate_limit():
    # 테스트 간 레이트 리밋 카운터 격리
    rate_limit._hits.clear()
    usage_limit._memory.clear()
    yield
    rate_limit._hits.clear()
    usage_limit._memory.clear()
