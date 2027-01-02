import re, httpx
c = httpx.Client(timeout=60, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0"})
r = c.get("https://www.data.go.kr/data/15083033/fileData.do"); t = r.text
print(r.status_code, len(t))
for m in re.finditer(r"(fileDownload|atchFileId|fn_fileDataDown|contentUrl|fileDetailSn|publicDataDetailPk)[^\n]{0,200}", t):
    print(m.group(0)[:200])
