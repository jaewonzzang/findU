# backend/school_pages.py
"""
학교별 페이지(findu.page/schools/…)에 쓸 자료를 프론트 쪽 JSON으로 적는다.

페이지는 배포할 때 미리 만들어 두므로 서버를 부르지 않는다. rents.json이나 지하철 자료를 고치면 다시 실행한다.
"""

import json
from pathlib import Path

from transit.table import neighborhoods_near
from universities import UNIVERSITIES

_DIR = Path(__file__).parent
PAGES_FILE = _DIR.parent / "frontend" / "src" / "data" / "schoolPages.json"


def _read(name: str) -> dict:
    return json.loads((_DIR / name).read_text(encoding="utf-8"))


def build() -> dict:
    rents, dongs = _read("rents.json"), _read("station_dongs.json")
    return {
        "months": rents["months"],
        "schools": {
            u["id"]: [
                {
                    "name": n["name"],
                    "dongs": sorted({dong for _, dong in dongs.get(n["id"], [])}),
                    "minutes": n["duration_minutes"],
                    "route": n["route_summary"],
                    "rent": n["monthly_rent"],
                    "deals": rents["count"].get(n["id"]),
                }
                for n in neighborhoods_near(u["id"])
            ]
            for u in UNIVERSITIES
        },
    }


def dump() -> str:
    return json.dumps(build(), ensure_ascii=False, indent=1) + "\n"


if __name__ == "__main__":
    PAGES_FILE.write_text(dump(), encoding="utf-8")
    print(f"{PAGES_FILE.name} 저장")
