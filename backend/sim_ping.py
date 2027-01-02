import json, time, httpx
from universities import UNIVERSITIES
out = {}
for u in UNIVERSITIES:
    q = f"[out:json][timeout:60];(way[amenity=university](around:900,{u['lat']},{u['lng']});relation[amenity=university](around:900,{u['lat']},{u['lng']}););out geom tags;"
    for host in ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"] * 4:
        try:
            r = httpx.post(host, data={"data": q}, timeout=90, headers={"User-Agent": "findu.page campus boundary"}); r.raise_for_status(); out[u["id"]] = r.json()["elements"]; break
        except Exception as e: print(u["id"], type(e).__name__, flush=True); time.sleep(8)
    print(u["id"], [(e["type"], e["tags"].get("name")) for e in out.get(u["id"], [])], flush=True); time.sleep(3)
json.dump(out, open("sim_points.json", "w"), ensure_ascii=False)
#
