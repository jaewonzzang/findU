# backend/models.py

from typing import Literal, List
from pydantic import BaseModel, Field


TransportMode = Literal["transit"]


class CommuteRequest(BaseModel):
    address: str = Field(max_length=200)
    transport_mode: TransportMode = "transit"
    max_commute_minutes: int | None = None
    # 자동완성·저장 주소처럼 좌표를 이미 아는 경우. 둘 다 있으면 지오코딩을 건너뛴다.
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)


class University(BaseModel):
    id: str
    name: str
    address: str
    lat: float
    lng: float


class Neighborhood(BaseModel):
    id: str
    name: str
    lat: float
    lng: float
    duration_minutes: int
    route_summary: str


class NeighborhoodRent(BaseModel):
    id: str
    monthly: int  # 만 원
    count: int  # 근거가 된 계약 수


class CommuteResult(BaseModel):
    university_id: str
    university_name: str
    university_address: str
    duration_minutes: int
    transport_mode: TransportMode
    route_summary: str


class HomeLocation(BaseModel):
    lat: float
    lng: float


class CommuteResponse(BaseModel):
    results: List[CommuteResult]
    home_location: HomeLocation | None = None
