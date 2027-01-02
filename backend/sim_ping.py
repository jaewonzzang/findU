import httpx
for u in ["https://api.vworld.kr/req/data?service=data&request=GetFeature&data=LP_PA_CBND_BUBUN&key=TEST&domain=findu.page&attrFilter=pnu:=:1144010800100010000&format=json",
          "https://api.vworld.kr/req/address?service=address&request=getcoord&key=TEST&type=PARCEL&address=x", "https://www.vworld.kr/", "https://business.juso.go.kr/addrlink/addrCoordApi.do?confmKey=TEST&resultType=json"]:
    for _ in range(2):
        try:
            r = httpx.get(u, timeout=20, follow_redirects=True); print(r.status_code, r.text[:250].replace("\n"," "), flush=True); break
        except Exception as e: print(u[:40], type(e).__name__, flush=True)
