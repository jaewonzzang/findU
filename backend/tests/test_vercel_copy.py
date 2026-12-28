"""Vercel에서 쓰는 패키지 목록이 백엔드와 같은지 확인한다."""

from pathlib import Path

ROOT = Path(__file__).parents[2]


def test_requirements_match():
    assert (ROOT / "frontend/api/requirements.txt").read_text() == (ROOT / "backend/requirements.txt").read_text()
