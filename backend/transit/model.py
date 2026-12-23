# backend/transit/model.py
"""
통학 시간 계산에 쓰는 가정값과, 역까지·역에서 걸어가거나 버스를 타는 시간.

지하철 구간은 시간표에서 나온 값이고, 역 밖 구간은 직선거리로 어림한다.
버스 시간표는 쓰지 않으므로 역에서 먼 곳일수록 실제와 차이가 커진다.
"""

import math

# 평시 배차간격(분). 첫 열차를 기다리는 시간은 이 값의 절반으로 본다.
# 출처: subway-etl의 HEADWAY_MIN (환승 간선에 들어 있는 값과 같다)
HEADWAY_MIN: dict[str, float] = {
    "2": 3,
    "5": 4,
    "7": 4,
    "경의·중앙선": 15,
    "경춘선": 20,
    "수인분당선": 8,
    "신분당선": 6,
    "인천국제공항선": 10,
    "서해선": 12,
    "경강선": 12,
    "GTX-A": 15,
    "9 급행": 10,
}
DEFAULT_HEADWAY_MIN = 5

WALK_M_PER_MIN = 72  # 1.2 m/s. 서울교통공사 환승 자료가 쓰는 보행속도
WALK_DETOUR = 1.3  # 직선거리 대비 실제로 걷는 거리
MAX_WALK_MIN = 20  # 이보다 멀면 버스를 탄다고 본다

BUS_WAIT_MIN = 10  # 정류장까지 걷고 기다리는 시간
BUS_DETOUR = 1.4
BUS_M_PER_MIN = 300  # 18 km/h

# 버스는 언제 올지, 얼마나 막힐지 모른다. 비슷하면 지하철과 걷기를 고르도록
# 경로를 고를 때만 더하고, 걸리는 시간에는 넣지 않는다.
BUS_PENALTY_MIN = 5

# 한강을 건너는 버스는 다리로 돌아가므로 시간을 더한다. 걸어서는 건너지 않는다고 본다.
RIVER_CROSSING_MIN = 10
HAN_RIVER = [  # (위도, 경도) 김포에서 하남까지 강 가운데를 이은 선
    (37.640, 126.700), (37.615, 126.780), (37.585, 126.810), (37.565, 126.860), (37.545, 126.890),
    (37.535, 126.920), (37.523, 126.940), (37.512, 126.960), (37.507, 126.980), (37.517, 127.000),
    (37.528, 127.020), (37.535, 127.040), (37.527, 127.060), (37.520, 127.080), (37.527, 127.100),
    (37.545, 127.110), (37.560, 127.125), (37.573, 127.150), (37.578, 127.185), (37.573, 127.210),
    (37.555, 127.235),
]


def distance_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = (
        math.sin((p2 - p1) / 2) ** 2
        + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    )
    return 2 * 6_371_000 * math.asin(math.sqrt(a))


def _side(a: tuple, b: tuple, p: tuple) -> bool:
    return (b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0])


def crosses_river(p: tuple[float, float], q: tuple[float, float]) -> bool:
    return any(
        _side(a, b, p) != _side(a, b, q) and _side(p, q, a) != _side(p, q, b)
        for a, b in zip(HAN_RIVER, HAN_RIVER[1:])
    )


def access_minutes(lat1: float, lng1: float, lat2: float, lng2: float) -> tuple[float, bool]:
    """역 밖 구간에 걸리는 시간과 버스를 타는지 여부."""
    meters = distance_m(lat1, lng1, lat2, lng2)
    walk = meters * WALK_DETOUR / WALK_M_PER_MIN
    bus = BUS_WAIT_MIN + meters * BUS_DETOUR / BUS_M_PER_MIN
    # 아주 먼 직선까지 강을 따질 필요는 없다. 어차피 고르지 않는다.
    if meters < 15_000 and crosses_river((lat1, lng1), (lat2, lng2)):
        return bus + RIVER_CROSSING_MIN, True
    if walk <= MAX_WALK_MIN and walk <= bus + 5:
        return walk, False
    return bus, True


def first_wait_minutes(line: str) -> float:
    return HEADWAY_MIN.get(line, DEFAULT_HEADWAY_MIN) / 2


# 같은 노선이지만 열차가 이어지지 않아 갈아타야 하는 곳: (노선, 이전 역, 갈림역, 다음 역), 양방향
BRANCH_WAIT_MIN = 5
_BRANCHES = [
    ("2", "뚝섬", "성수", "용답"),
    ("2", "건대입구", "성수", "용답"),
    ("2", "문래", "신도림", "도림천"),
    ("2", "대림", "신도림", "도림천"),
    ("1", "구일", "구로", "가산디지털단지"),
    ("1", "석수", "금천구청", "광명"),
    ("1", "세마", "병점", "서동탄"),
    ("5", "길동", "강동", "둔촌동"),
]
BRANCH_CHANGES = {(line, a, j, b) for line, a, j, b in _BRANCHES} | {(line, b, j, a) for line, a, j, b in _BRANCHES}

# 6호선 응암순환은 응암 → 역촌 → 불광 → 독바위 → 연신내 → 구산 → 응암 한 방향으로만 돈다.
_LOOP = ["응암", "역촌", "불광", "독바위", "연신내", "구산", "응암"]
MISSING_RIDES = {("6", b, a) for a, b in zip(_LOOP, _LOOP[1:])}

# 9호선 급행. 원본 자료에는 완행만 있어 여기서 보탠다.
# 완행 65.4분, 급행 42.6분(김포공항 ↔ 종합운동장, subway-etl이 시간표에서 잰 값)의 비율을 모든 구간에 쓴다.
EXPRESS_LINE = "9 급행"
EXPRESS_OF = "9"
EXPRESS_RATIO = 42.6 / 65.4
EXPRESS_STOPS = [
    "김포공항", "마곡나루", "가양", "염창", "당산", "여의도", "노량진", "동작",
    "고속터미널", "신논현", "선정릉", "봉은사", "종합운동장", "석촌", "올림픽공원", "중앙보훈병원",
]
