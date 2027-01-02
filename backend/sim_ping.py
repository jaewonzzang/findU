import json, time, httpx
from universities import UNIVERSITIES
parts = "".join(f"relation[amenity=university](around:700,{u['lat']},{u['lng']});" for u in UNIVERSITIES)
q = f"[out:json][timeout:180];({parts});out geom;"
for host in ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter"] * 3:
    try:
        r = httpx.post(host, data={"data": q}, timeout=100, headers={"User-Agent": "findu.page campus boundary"}); r.raise_for_status(); e = r.json()["elements"]
        if not e: print(host, "empty", flush=True); continue
        print(host, len(e), [x["tags"].get("name") for x in e], flush=True); break
    except Exception as x: print(host, type(x).__name__, str(x)[:80], flush=True); time.sleep(3)
json.dump(e, open("sim_points.json", "w"), ensure_ascii=False)
