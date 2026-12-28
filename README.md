# findU · 집 주소로 찾는 통학 가능 대학

> 집 주소 하나로 수도권 38개 대학까지의 통학 시간을 계산해 가까운 순으로 보여주는 웹 앱.

[![CI](https://github.com/jaewonzzang/findU/actions/workflows/ci.yml/badge.svg)](https://github.com/jaewonzzang/findU/actions/workflows/ci.yml)

대학을 고를 때 "집에서 다닐 만한가"는 중요한 기준이지만, 확인하려면 대학마다 지도 앱을 열어 길찾기를 반복해야 한다. findU는 주소 한 번으로 이 비교를 한 화면에 끝낸다.

![주요 화면](docs/demo.gif)

**▶ Live Demo — https://findu.page/** (로그인 없이 바로 검색 가능)

|  |  |
|---|---|
| 🏫 수도권 대학 **38개** 지원 | ⚡ 지하철 시간표를 미리 계산해 외부 길찾기 호출 없이 응답 |
| 🔐 Kakao OAuth 로그인 | 🚀 Vercel + Railway 배포 |
| 🧪 GitHub Actions CI + pytest | 👤 1인 기획 · 개발 · 배포 |

**Tech.** FastAPI · React 18 · TypeScript · Supabase · Naver/Kakao API

---

## 프로젝트 소개

**문제.** 수험생이 대학을 고를 때 통학 가능성은 큰 기준이다. 그런데 지도 앱은 한 번에 한 경로만 알려줘서, 후보 대학마다 길찾기를 따로 돌려 머릿속으로 비교해야 한다.

**해결.** 집 주소를 한 번 입력하면, 수도권 대학 38곳(분캠 포함)까지의 통학 시간을 계산해 가까운 순으로 정렬한다. 입력한 주소를 Naver Geocoding으로 좌표로 바꾸고, 미리 계산해 둔 "역 → 대학" 시간표에 "집 → 역" 시간을 더해 가장 빠른 역을 고른 뒤, 최대 통학 시간으로 걸러 지도에 마커로 뿌린다.

**결과.** "어느 대학이 통학권인가"를 검색 한 번으로 판단할 수 있고, 로그인하면 집 주소와 관심 대학을 저장해 다음에 클릭 한 번으로 다시 본다. Vercel·Railway에 배포돼 실제로 돌아간다.

---

## 주요 기능

### 통학 시간 검색
- **무엇** — 집 주소나 역 이름을 넣으면 대학 38곳까지의 소요 시간을 가까운 순으로 정렬하고, 슬라이더로 최대 통학 시간을 걸러 본다.
- **왜** — 여러 대학을 한 기준(통학 시간)으로 한눈에 비교하는 게 이 앱의 핵심 가치다.
- **어떻게** — 대학마다 거꾸로 다익스트라를 돌려 역 801곳(노선별) × 대학 38곳 표를 서버 시작 때 만들고, 검색할 때는 가장 빠른 역만 고른다. 9호선은 급행까지 비교한다. 가까운 5곳을 먼저 보여주고, 학교를 고르면 경로와 위치를 함께 보여준다.

### 대학에서 동네 찾기
- **무엇** — 대학을 고르면 다니기 가까운 역 5곳을 시간순으로 보여준다. "이대", "연대"처럼 줄여 써도 찾는다.
- **왜** — 자취할 동네를 정할 때는 질문이 반대다. 집이 아니라 학교가 정해져 있다.
- **어떻게** — 역 → 대학 표를 거꾸로 읽어 후보를 추리고, 그 역을 집으로 검색했을 때와 같은 계산으로 시간을 구한다. 외부 API를 쓰지 않아 검색 횟수에 넣지 않는다.

### 주소 자동완성
- **무엇** — 입력하는 동안 역, 주소, 장소 순으로 후보를 띄운다. "잠시"까지만 쳐도 잠실역이 나온다.
- **왜** — Kakao 장소 검색만 쓰면 "잠실"에 잠실역이 안 나왔고, Naver Geocoding은 "강남역" 같은 장소명을 못 잡는다.
- **어떻게** — 역은 서버가 준 목록을 브라우저가 자모 단위로 바로 찾고, 주소와 장소는 Kakao 로컬 검색을 백엔드로 프록시해 뒤에 붙인다. 후보에 좌표가 있어 고른 뒤에는 지오코딩을 건너뛴다.

### 로그인 · 즐겨찾기 (Kakao · Naver · Google OAuth)
- **무엇** — 카카오, 네이버, 구글로 로그인한 뒤 집 주소를 저장하고 관심 대학을 찜한다. 지도에서는 별 핀(저장 주소)과 학사모 마커(관심 대학)로 구분된다.
- **왜** — 매번 주소를 다시 입력하는 번거로움을 없애고, 관심 대학을 모아 본다.
- **어떻게** — 세션 쿠키 기반 로그인에 `state` 파라미터로 CSRF를 막는다. 저장 데이터는 Supabase에 둔다.

### 학교별 페이지
- **무엇** — `/schools/sogang`처럼 학교마다 근처 동네 월세와 통학 시간을 보여주는 페이지 38개와, 대학가 월세 순위(`/rents`).
- **왜** — 첫 화면은 스크립트가 돌아야 내용이 나와서 "서강대 자취 월세" 같은 검색에 걸릴 글이 없었다.
- **어떻게** — `school_pages.py`가 자료를 JSON으로 적고, 프론트 빌드가 주소마다 HTML과 `sitemap.xml`을 만든다. 월세가 바뀌는 달마다 함께 갱신된다.

### 오류 처리 · 레이트 리밋
- **무엇** — 주소가 안 잡히면 404, 지오코딩 API가 죽으면 503을 준다. 지어낸 시간은 보여주지 않는다. 엔드포인트별로 요청 수를 제한한다.
- **왜** — 지오코딩과 자동완성의 외부 API 쿼터를 보호하고, 대량 수집을 막는다.
- **어떻게** — `/api/commute` IP당 분당 10회, `/api/autocomplete` 60회로 버킷을 분리한다. 검색은 하루 비로그인 10회, 로그인 20회까지이고 서비스 전체 한도도 따로 둔다. 횟수는 Supabase에 저장하고, Supabase가 응답하지 않으면 메모리로 센다. 쿠키는 로그인할 때만 쓰고 2주 뒤 만료된다. (`backend/usage_limit.py`)

---

## Stacks 🧭

### Backend
![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=Python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=FastAPI&logoColor=white)
![Pydantic](https://img.shields.io/badge/Pydantic-E92063?style=for-the-badge&logo=Pydantic&logoColor=white)

### Frontend
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=TypeScript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=Vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06B6D4?style=for-the-badge&logo=Tailwind%20CSS&logoColor=white)

### Database / Auth
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?style=for-the-badge&logo=Supabase&logoColor=white)
![Naver](https://img.shields.io/badge/NAVER%20Cloud-03C75A?style=for-the-badge&logo=Naver&logoColor=white)
![Kakao](https://img.shields.io/badge/Kakao-FFCD00?style=for-the-badge&logo=Kakao&logoColor=black)

### Deploy
![Vercel](https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=Vercel&logoColor=white)
![Railway](https://img.shields.io/badge/Railway-0B0D0E?style=for-the-badge&logo=Railway&logoColor=white)

---

## 화면 구성 📺

| 추천 장소 | 가까운 순 결과 | 학교를 고르면 경로와 위치 |
| :---: | :---: | :---: |
| <img width="280" src="docs/screenshot/suggest.jpg"/> | <img width="280" src="docs/screenshot/results.jpg"/> | <img width="280" src="docs/screenshot/selected.jpg"/> |

---

## 아키텍처

```mermaid
flowchart TD
    A["사용자: 도로명 주소 입력<br/>(자동완성: Kakao 키워드 검색)"] --> B[POST /api/commute]
    B --> C[Naver Geocoding: 주소 → 좌표]
    C --> D{하루 검색 횟수 확인}
    D -->|초과| X[429: 로그인 또는 내일 다시]
    D -->|남음| E["역마다 집 → 역 + 미리 계산한 역 → 대학<br/>가장 빠른 역 선택"]
    E --> F[시간순 정렬]
    F --> G[최대 통학시간 필터 → 지도 마커 렌더링]
```

지하철 데이터는 서울교통공사·행정안전부 공공데이터(공공누리 제1유형)를 [subway-etl](https://github.com/minseok852/subway-etl)이 정리한 것이다. 출처와 한계는 [`backend/transit/NOTICE.md`](./backend/transit/NOTICE.md)에 있다.

### 디렉토리 구조

```bash
├── README.md
├── CLAUDE.md : 작업 가드레일 (아키텍처·엔드포인트·제약)
├── .github/workflows/ci.yml : 백엔드 테스트 + 프론트 빌드
│
├── backend/ : FastAPI + httpx (외부 API 비동기 호출)
│   ├── main.py : 앱 · CORS/세션 미들웨어 · 핵심 엔드포인트
│   ├── models.py : Pydantic 입출력 (CommuteRequest/Response, University)
│   ├── commute_service.py : 지오코딩 + 통학 시간 조립
│   ├── usage_limit.py : 하루 검색 횟수 제한 (Supabase)
│   ├── transit/ : 지하철 데이터 + 역 → 대학 시간표 계산
│   ├── naver_client.py : Naver Geocoding
│   ├── kakao_client.py : Kakao 로컬 주소·장소 검색 (자동완성)
│   ├── auth.py : Kakao OAuth (세션 쿠키)
│   ├── favorites.py : 저장 주소·관심 대학 (Supabase PostgREST)
│   ├── rate_limit.py : IP당 엔드포인트별 레이트 리밋
│   ├── universities.py / .json : 정적 수도권 38개 대학
│   └── tests/ : pytest (외부 호출 모킹)
│
├── frontend/ : Vite + React 18 + TypeScript + Tailwind
│   └── src/
│       ├── App.tsx : React Router (/ , /universities , /about)
│       ├── api.ts : 백엔드 fetch 래퍼
│       ├── hooks/ : useSearch · useAuth · useFavorites
│       ├── components/ : MinimalSearchBar, MapContainer, AuthButton,
│       │                 SavedAddresses ...
│       ├── pages/ : UniversityList · About
│       ├── data/ : 대학 목록 정적 데이터
│       └── types/ : 공유 TypeScript 인터페이스
│
└── docs/ : API 명세 · Kakao OAuth 설정 · 데모
```

---

## 핵심 구현 결정

### 왜 길찾기 API 대신 직접 계산하는가
처음에는 Naver Directions로 자동차 시간을 구해 × 1.3 + 15분으로 추산했다. 검색 한 번에 38건이 나가 무료분으로는 하루 50번 정도가 한계였고, 약관상 결과를 저장할 수도 없었다. 지하철 시간표는 저장과 상업적 이용이 가능한 공공데이터라서, 이걸로 직접 계산하면 비용 없이 자동차가 아닌 지하철 시간을 보여줄 수 있다. 대신 버스 시간표와 9호선 외 급행이 빠진다. (`backend/transit/`)

### 왜 즐겨찾기만 Supabase에 저장하는가
저장 주소와 관심 대학은 재시작 뒤에도 남아야 한다. 사용자 데이터가 처음 생긴 이 시점에 DB를 붙였다. 클라이언트 라이브러리 없이 이미 쓰던 httpx로 Supabase PostgREST를 직접 호출하고, 테이블은 RLS를 켠 뒤 정책을 만들지 않아 service role 키를 가진 백엔드만 접근하게 잠갔다. (`backend/favorites.py`)

---

## Known Limitations

| 한계 | 지금 상태 | 다음 단계 |
|---|---|---|
| 버스 시간표와 일부 급행이 없음 | 급행은 9호선만 근사로 넣음. 역 밖은 거리로 어림. 구글 지도와 14개 구간을 비교하면 평균 6분, 최대 11분 차이 | 급행 구간과 버스 노선 추가 |
| 분당 레이트 리밋이 단일 프로세스 | 프로세스 메모리에 둠. 인스턴스가 여러 개면 한도가 배수로 늘어남 (하루 한도는 Supabase라 무관) | Redis로 공유 |
| 대학 목록이 정적 JSON | 수도권 38곳 좌표를 고정값으로 관리 | 전국 확대 시 대학알리미 공공데이터로 교체 |
| IP 기준 비로그인 한도 | 같은 와이파이를 쓰는 사람끼리 하루 10회를 나눠 씀 | 로그인하면 회원별로 셈 |

---

## What I Learned

- **외부 API 장애를 고려한 폴백 설계** — 외부 장애(503)와 사용자 입력 오류(404)를 구분하고, 좌표를 이미 알면 외부 API 없이 답한다.
- **목적지가 고정이면 거꾸로 미리 푼다** — 대학에서 역방향으로 최단 경로를 한 번 구해 두면 어떤 출발지든 표만 보고 답할 수 있다. 검색마다 나가던 외부 호출 38건이 0건이 됐다.
- **외부 API 약관이 설계를 바꾼다** — 호출을 아끼려고 주간 캐시를 만들었지만, 결과 재사용을 금지하는 Naver Maps 약관을 확인하고 걷어냈다. 결국 저장할 수 있는 공공데이터로 직접 계산하는 쪽으로 옮겼다.
- **OAuth 세션 인증 구현** — `state`로 CSRF를 막고, 배포 환경에서 쿠키가 first-party로 실리도록 프록시 구조를 잡았다.
- **GitHub Actions 기반 CI 구축** — push마다 백엔드 pytest와 프론트 빌드를 자동 검증하게 했다.

---

## 시작 가이드

### Requirements
- [Python 3.11+](https://www.python.org/downloads/)
- [Node.js 18+](https://nodejs.org/) / npm

### Backend
```bash
$ cd backend
$ pip install -r requirements.txt
$ uvicorn main:app --reload
# → http://localhost:8000/api/health · http://localhost:8000/docs (Swagger)
```
환경 변수는 `backend/.env.example` 참고. Naver·Kakao 키가 없으면 주소 검색은 503이고, 좌표를 함께 보낸 요청은 그대로 계산된다. 로그인 설정은 [카카오](./docs/kakao-oauth-setup.md), [네이버](./docs/naver-oauth-setup.md), [구글](./docs/google-oauth-setup.md) 문서 참고.

테스트:
```bash
$ cd backend
$ pip install -r requirements-dev.txt
$ pytest tests
```

### Frontend
```bash
$ cd frontend
$ npm install
$ npm run dev     # http://localhost:5173
```
환경 변수 `VITE_NAVER_MAP_CLIENT_ID`(Naver Maps JS SDK). `/api`는 dev 프록시로 백엔드에 붙어 배포와 같은 first-party 쿠키 구조로 돈다.
