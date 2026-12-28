# findU API 명세

Base URL (로컬): `http://localhost:8000`
모든 엔드포인트는 `/api` 프리픽스. 인증은 세션 쿠키(`session`) 기반이며 `/api/me/*`는 로그인 필수.

## 공개 엔드포인트

### `GET /api/health`
연동 상태 확인(외부 호출 없음).

```json
{ "status": "ok", "naver_keys": true, "kakao_key": true, "favorites_store": true, "session_secret": true, "direct_access_blocked": true, "sees_client_ip": true }
```

### `GET /api/universities`
정적 수도권 38개 대학 목록.

```json
[ { "id": "snu", "name": "서울대학교", "address": "...", "lat": 37.45, "lng": 126.95 } ]
```

### `POST /api/commute`
집 주소 → 각 대학 통학 시간(가까운 순 정렬). IP당 분당 10회 제한. 하루 횟수도 센다(비로그인 10회, 로그인 20회, 한국 시간 자정 초기화). 서비스 전체 한도는 하루 3,000회(`GLOBAL_DAILY_LIMIT`)로, 폭주를 막는 안전장치다.

요청:
```json
{ "address": "서울시청", "transport_mode": "transit", "max_commute_minutes": 60 }
```
- `transport_mode`: `"transit"`만 받는다(생략 가능).
- `max_commute_minutes`: `int | null`. null이면 전체 반환.
- `lat`, `lng`: `float | null`(선택). 둘 다 있으면 지오코딩 없이 이 좌표를 출발지로 쓴다. 자동완성·저장 주소 검색에서 보낸다.
- 좌표 없이 역·장소 이름만 오면 Naver 지오코딩 실패 후 Kakao 키워드 검색의 첫 결과를 쓴다.

응답:
```json
{
  "results": [
    {
      "university_id": "snu",
      "university_name": "서울대학교",
      "university_address": "...",
      "duration_minutes": 42,
      "transport_mode": "transit",
      "route_summary": "강남역 → 낙성대역 → 버스, 환승 없음"
    }
  ],
  "home_location": { "lat": 37.5665, "lng": 126.9780 }
}
```
- `duration_minutes`는 지하철 역간 소요 시간으로 계산한 어림값이다. 급행과 버스 시간표는 없다. (`backend/transit/NOTICE.md`)
- 지오코딩 API를 쓸 수 없음 → `503` + `{ "detail": "..." }`. 좌표를 함께 보내면 외부 API 없이 계산한다.
- 주소 매칭 0건(입력 오류) → `404` + `{ "detail": "..." }`.
- 하루 한도 초과 → `429` + `{ "detail": "...", "code": "login_required" | "daily_user" | "daily_total" }`

### `GET /api/universities/{university_id}/neighborhoods`
대학에 다니기 가까운 역 5곳. 시간순이고 검색 횟수에 넣지 않는다. 없는 대학이면 404.
`monthly_rent`는 만 원 단위의 대략적인 월세로 `backend/rents.json`에서 읽는다. 계약이 적은 동네는 `null`이다.

```json
[{"id": "대흥역-6호선", "name": "대흥역", "lat": 37.5477, "lng": 126.9421, "duration_minutes": 9, "route_summary": "걸어서", "monthly_rent": 70}]
```

### `GET /api/stations`
자동완성용 역 목록 `[{ "name": "잠실역", "lines": ["2호선", "8호선"], "lat": 37.51, "lng": 127.10 }]`. 하루 캐시한다.

### `GET /api/autocomplete?query=`
Kakao 로컬 주소·장소 검색 프록시. 주소를 앞에 둔다. 2글자 미만이면 빈 배열. IP당 분당 60회.

## 인증 (Kakao · Naver · Google OAuth)

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/auth/providers` | 쓸 수 있는 로그인 방법. `["kakao", "naver", "google"]` |
| GET | `/api/auth/{kakao,naver,google}/login` | 동의 페이지로 리다이렉트 (`state`로 CSRF 방어) |
| GET | `/api/auth/{kakao,naver,google}/callback` | 콜백. 성공 시 세션 쿠키 발급, 실패 시 `/?login=failed` |
| GET | `/api/auth/me` | 현재 사용자. 로그아웃 상태면 `401` |
| POST | `/api/auth/logout` | 세션 쿠키 삭제 |

세션 쿠키는 `SESSION_MAX_AGE`(기본 2주) 후 만료. 배포 시 `Secure`, 로컬 http는 `SESSION_HTTPS_ONLY=false`로 해제.

## 즐겨찾기 (로그인 필수 · Supabase)

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET / POST | `/api/me/addresses` | 저장 주소 조회 / 추가 |
| DELETE | `/api/me/addresses/{id}` | 저장 주소 삭제 |
| GET | `/api/me/universities` | 관심 대학 조회 |
| PUT / DELETE | `/api/me/universities/{id}` | 관심 대학 추가 / 제거 |

로그아웃 상태로 호출 시 `401`.
