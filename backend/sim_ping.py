import csv, io, json, zipfile, collections, httpx
c = httpx.Client(timeout=httpx.Timeout(300, connect=15), follow_redirects=True, headers={"User-Agent": "Mozilla/5.0", "Referer": "https://www.data.go.kr/data/15083033/fileData.do"})
import time
def get(u, **k):
    for i in range(3):
        try: return c.get(u, **k)
        except httpx.TransportError as e: print(type(e).__name__, flush=True); time.sleep(5)
    raise SystemExit("접속 실패")
B = "https://www.data.go.kr"
j = get(B + "/tcs/dss/selectFileDataDownload.do", params={"publicDataPk": "15083033", "publicDataDetailPk": "uddi:86f46f63-829a-46c1-abdd-d8e66846b6da", "fileDetailSn": "1"})
print(j.status_code, j.text[:300])
d = j.json()
r = get(B + "/cmm/cmm/fileDownload.do", params={"atchFileId": d["atchFileId"], "fileDetailSn": d.get("fileDetailSn", "1")})
print(r.status_code, len(r.content), r.headers.get("content-disposition"))
z = zipfile.ZipFile(io.BytesIO(r.content)); D = json.load(open("sim_dongs.json"))["dongs"]
out = collections.defaultdict(lambda: collections.defaultdict(list)); n = 0; first = True; codes = collections.Counter()
for i in z.infolist():
    name = i.filename if i.flag_bits & 0x800 else i.filename.encode("cp437").decode("cp949", "replace")
    print(name, i.file_size)
    if not any(x in name for x in ("서울", "경기", "인천")) or not name.endswith("csv"): continue
    for row in csv.DictReader(io.TextIOWrapper(z.open(i), "utf-8-sig")):
        if first: print(list(row.items())); first = False
        n += 1; g, dong = row["시군구코드"], row["법정동명"].split(" ")[0]
        codes[g] += 1
        if dong in D.get(g, {}):
            b, s = row["지번본번지"], row["지번부번지"]
            k = ("산" if row["대지구분코드"] == "2" else "") + b + ("-" + s if s and s != "0" else "")
            out[g + " " + dong][k].append((float(row["위도"]), float(row["경도"])))
pts = {d: {k: [round(sum(x) / len(v), 6) for x in zip(*v)] for k, v in ks.items()} for d, ks in out.items()}
json.dump(pts, open("sim_points.json", "w"), ensure_ascii=False, separators=(",", ":"))
print("행", n, "동", len(pts), "번지", sum(map(len, pts.values())), "없는 구", [g for g in D if g not in codes])
# 1
