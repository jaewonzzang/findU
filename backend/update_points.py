# backend/update_points.py
"""
번지의 좌표를 소상공인시장진흥공단 상가(상권)정보에서 모아 jibun_points.json에 적는다.

국토교통부 계약에는 번지만 있고 좌표가 없다. 카카오·네이버 주소 검색은 결과를 저장할 수 없어서, 이용 제한이 없는
이 자료를 쓴다. (https://www.data.go.kr/data/15083033/fileData.do, 석 달마다 나온다)
새 건물이 늘면 가끔 다시 실행한다. GitHub Actions의 "월세 갱신"에서 "번지 좌표도 다시 받기"를 고르면 된다.
"""

import csv
import io
import json
import re
import time
import zipfile
from collections import defaultdict
from pathlib import Path

import httpx

from blocks import campus_dongs

POINTS_FILE = Path(__file__).with_name("jibun_points.json")
SITE = "https://www.data.go.kr"
PAGE = f"{SITE}/data/15083033/fileData.do"
REGIONS = ("서울", "경기", "인천")


def _get(client: httpx.Client, url: str, **params) -> httpx.Response:
    for attempt in range(6):
        try:
            res = client.get(url, params=params)
            res.raise_for_status()
            return res
        except httpx.HTTPError as e:
            print(type(e).__name__)
            time.sleep(5 * (attempt + 1))
    raise SystemExit("상가 자료를 받지 못함")


def download() -> zipfile.ZipFile:
    headers = {"User-Agent": "Mozilla/5.0", "Referer": PAGE}
    with httpx.Client(timeout=httpx.Timeout(300, connect=15), follow_redirects=True, headers=headers) as client:
        detail = re.search(r"fn_fileDataDown\('15083033', '(uddi:[\w-]+)'", _get(client, PAGE).text)[1]
        file = _get(
            client, f"{SITE}/tcs/dss/selectFileDataDownload.do",
            publicDataPk="15083033", publicDataDetailPk=detail, fileDetailSn="1",
        ).json()
        body = _get(
            client, f"{SITE}/cmm/cmm/fileDownload.do",
            atchFileId=file["atchFileId"], fileDetailSn=file.get("fileDetailSn", "1"),
        ).content
    return zipfile.ZipFile(io.BytesIO(body))


def _file_name(info: zipfile.ZipInfo) -> str:
    return info.filename if info.flag_bits & 0x800 else info.filename.encode("cp437").decode("cp949", "replace")


def collect(rows, wanted: set[str]) -> dict[str, dict[str, list]]:
    found = defaultdict(lambda: defaultdict(list))
    for row in rows:
        dong = f"{row['시군구코드']} {row['법정동명'].split(' ')[0]}"
        if dong not in wanted or not row["위도"]:
            continue
        sub = row["지번부번지"]
        jibun = ("산" if row["대지구분코드"] == "2" else "") + row["지번본번지"] + (f"-{sub}" if sub not in ("", "0") else "")
        found[dong][jibun].append((float(row["위도"]), float(row["경도"])))
    return found


def main() -> None:
    wanted = {f"{district} {dong}" for pairs in campus_dongs().values() for district, dong in pairs}
    points = {}
    with download() as archive:
        for info in archive.infolist():
            if info.filename.endswith(".csv") and any(r in _file_name(info) for r in REGIONS):
                rows = csv.DictReader(io.TextIOWrapper(archive.open(info), "utf-8-sig"))
                for dong, by_jibun in collect(rows, wanted).items():
                    points[dong] = {
                        jibun: [round(sum(axis) / len(found), 5) for axis in zip(*found)]
                        for jibun, found in sorted(by_jibun.items())
                    }
    missing = wanted - points.keys()
    if len(missing) > len(wanted) * 0.2:
        raise SystemExit(f"좌표가 없는 동이 {len(missing)}곳이라 저장하지 않음")
    lines = ",\n".join(
        f"{json.dumps(d, ensure_ascii=False)}:{json.dumps(points[d], ensure_ascii=False, separators=(',', ':'))}"
        for d in sorted(points)
    )
    POINTS_FILE.write_text("{\n" + lines + "\n}\n", encoding="utf-8")
    print(f"{len(points)}개 동 번지 {sum(map(len, points.values()))}곳 저장, 없는 동 {sorted(missing)}")


if __name__ == "__main__":
    main()
