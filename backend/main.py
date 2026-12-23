# backend/main.py

import asyncio
import logging
import os
from contextlib import asynccontextmanager

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.sessions import SessionMiddleware

from models import CommuteRequest, CommuteResponse, Neighborhood, NeighborhoodRent, University
from universities import UNIVERSITIES
from client_ip import is_allowed_origin_request, proxy_header_state, proxy_secret
from commute_service import GeocodingUnavailableError, get_commute_results
from kakao_client import KakaoKeyMissingError, suggest
from naver_client import AddressNotFoundError
from rate_limit import autocomplete_rate_limit, commute_rate_limit
from auth import router as auth_router
from favorites import router as favorites_router
from rent import RentUnavailableError, keep_rents_ready, rent_key, rents_of
from session_secret import IS_CONFIGURED as SESSION_SECRET_CONFIGURED, SESSION_SECRET
from transit.table import commute_table, neighborhoods_near, station_list
from usage_limit import SearchLimitError, consume_search

logger = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(_: FastAPI):
    warm_up = None
    if rent_key():
        warm_up = asyncio.create_task(keep_rents_ready(lambda: [neighborhoods_near(u["id"]) for u in UNIVERSITIES]))
    yield
    if warm_up:
        warm_up.cancel()


app = FastAPI(title="findU Prototype API", lifespan=lifespan)
commute_table()  # 첫 검색이 느리지 않게, 데이터가 깨졌으면 배포가 바로 실패하게

allowed_origins = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 배포(프론트/백엔드 도메인 분리) 시 SESSION_SAMESITE=none 필요(https 전제).
app.add_middleware(
    SessionMiddleware,
    secret_key=SESSION_SECRET,
    same_site=os.getenv("SESSION_SAMESITE", "lax"),
    # 기본값을 켜 둬서 배포 환경이 별도 설정 없이도 https 전용 쿠키를 쓴다.
    # http 로 도는 로컬 개발에서만 SESSION_HTTPS_ONLY=false 로 내린다.
    https_only=os.getenv("SESSION_HTTPS_ONLY", "true").lower() != "false",
    # 쿠키 수명과 서명 만료를 함께 제한한다. 기본 2주이고, 쓸 때마다 다시 2주로 늘어난다.
    max_age=int(os.getenv("SESSION_MAX_AGE", str(14 * 24 * 60 * 60))),
)


@app.middleware("http")
async def only_from_frontend(request: Request, call_next):
    """Railway 주소로 바로 들어온 요청을 막는다. IP를 꾸며 한도를 피하는 길이기 때문이다."""
    if not is_allowed_origin_request(request):
        return JSONResponse(status_code=403, content={"detail": "허용되지 않은 접근이에요."})
    return await call_next(request)


@app.exception_handler(SearchLimitError)
async def search_limit_handler(_: Request, exc: SearchLimitError):
    return JSONResponse(status_code=429, content={"detail": exc.detail, "code": exc.code})


app.include_router(auth_router)
app.include_router(favorites_router)


@app.get("/api/universities", response_model=list[University])
def get_universities():
    """
    정적 명문대 리스트 반환.
    프론트에서 대학 목록을 지도 마커용으로 쓸 때 사용.
    """
    return UNIVERSITIES


@app.get("/api/universities/{university_id}/neighborhoods", response_model=list[Neighborhood])
def get_neighborhoods(university_id: str):
    """대학에 다니기 좋은 역 5곳. 외부 API를 쓰지 않고 답도 38가지뿐이라 검색 횟수에 넣지 않는다."""
    if university_id not in commute_table():
        raise HTTPException(status_code=404, detail="findU에 없는 대학이에요.")
    return neighborhoods_near(university_id)


@app.get(
    "/api/universities/{university_id}/rents",
    response_model=list[NeighborhoodRent],
    dependencies=[Depends(autocomplete_rate_limit)],
)
async def get_rents(university_id: str):
    """동네별 대략적인 월세. 처음 받을 때 몇 초 걸릴 수 있어 동네 목록과 따로 준다."""
    if university_id not in commute_table():
        raise HTTPException(status_code=404, detail="findU에 없는 대학이에요.")
    places = await run_in_threadpool(neighborhoods_near, university_id)
    try:
        rents = await rents_of(places)
    except RentUnavailableError as e:
        logger.error(f"Rent data unavailable: {e}")
        raise HTTPException(status_code=503, detail=f"월세 자료를 받지 못했어요. ({e})")
    except (KakaoKeyMissingError, httpx.HTTPError) as e:
        logger.error(f"Kakao region lookup failed: {type(e).__name__}")
        raise HTTPException(status_code=503, detail="역 근처 동을 찾지 못했어요.")
    return [{"id": id, **rent} for id, rent in rents.items()]


@app.get("/api/stations")
def get_stations(response: Response):
    """자동완성용 역 목록. 거의 바뀌지 않으므로 브라우저에 하루 저장해 둔다.

    로그인한 사람의 응답에는 세션 쿠키가 붙으므로 Vercel 같은 공용 캐시에는 두지 않는다.
    """
    response.headers["Cache-Control"] = "private, max-age=86400"
    return station_list()


@app.post(
    "/api/commute",
    response_model=CommuteResponse,
    dependencies=[Depends(commute_rate_limit)],
)
async def calculate_commute(request: CommuteRequest, http_request: Request):
    """
    집 주소 + 교통수단 + 최대 통학시간을 받아
    각 명문대까지의 통학 시간 결과를 반환.
    """
    try:
        results, home_location = await get_commute_results(
            address=request.address,
            transport_mode=request.transport_mode,
            max_commute_minutes=request.max_commute_minutes,
            lat=request.lat,
            lng=request.lng,
            before_compute=lambda: consume_search(http_request),
        )
    except AddressNotFoundError:
        raise HTTPException(
            status_code=404,
            detail="주소를 찾을 수 없어요. 도로명 주소나 역 이름을 다시 확인해 주세요.",
        )
    except GeocodingUnavailableError:
        raise HTTPException(
            status_code=503,
            detail="지금은 주소를 찾을 수 없어요. 잠시 후 다시 시도하거나 목록에서 골라 주세요.",
        )
    return CommuteResponse(results=results, home_location=home_location)


@app.get("/api/autocomplete", dependencies=[Depends(autocomplete_rate_limit)])
async def autocomplete(query: str = ""):
    """
    Kakao 로컬 검색 프록시. 주소와 장소를 함께 찾는다. 역 이름은 /api/stations로 프론트가 직접 찾는다.
    검색어가 2글자 미만이면 Kakao를 호출하지 않고 빈 리스트 반환(쿼터 절약).
    각 후보: {name, address, lat, lng} (lat=Kakao y, lng=Kakao x).
    """
    if len(query.strip()) < 2:
        return []

    try:
        return await suggest(query.strip())
    except KakaoKeyMissingError:
        raise HTTPException(status_code=500, detail="KAKAO_REST_API_KEY not configured")
    except (httpx.HTTPStatusError, httpx.RequestError) as e:
        # Kakao 비정상 응답/네트워크 오류는 빈 결과로 처리해
        # 프론트 자동완성이 조용히 비도록 함(검색 흐름 차단 방지).
        logger.error(f"Kakao autocomplete error: {e}")
        return []


@app.get("/api/health")
def health(request: Request):
    """플랫폼 헬스체크용. 외부 API를 호출하지 않아 쿼터를 쓰지 않는다."""
    return {
        "status": "ok",
        "naver_keys": bool(os.getenv("NAVER_CLIENT_ID") and os.getenv("NAVER_CLIENT_SECRET")),
        "kakao_key": bool(os.getenv("KAKAO_REST_API_KEY")),
        "favorites_store": bool(os.getenv("SUPABASE_URL") and os.getenv("SUPABASE_SERVICE_ROLE_KEY")),
        "rent_key": bool(rent_key()),
        "session_secret": SESSION_SECRET_CONFIGURED,
        "direct_access_blocked": bool(proxy_secret()),
        "proxy_header": proxy_header_state(request),
        # false면 사용자 IP 대신 Vercel 서버 IP로 세고 있다는 뜻이다.
        "sees_client_ip": "x-vercel-forwarded-for" in request.headers,
    }


@app.get("/")
def root():
    return {"message": "findU prototype backend is running"}
