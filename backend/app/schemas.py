from datetime import date, datetime
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


EVENT_CATEGORIES = [
    "Festivals",
    "Concerts",
    "Sports events",
    "College festivals",
    "Exhibitions",
    "Religious gatherings",
    "Tourist attractions",
    "Public events",
]

DATA_SOURCES = ("real_historical", "manual_observation", "synthetic_demo")


class StateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    code: str
    country: str


class StateCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    code: str = Field(..., min_length=2, max_length=10)
    country: str = Field(default="India", max_length=80)


class DistrictOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    state_id: int
    name: str
    region: str
    latitude: float
    longitude: float
    city_count: int = 0
    venue_count: int = 0


class CityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    district_id: int
    district_name: str = ""
    name: str
    latitude: float
    longitude: float
    venue_count: int = 0


class VenueOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    city_id: int
    city_name: str = ""
    district_id: int
    district_name: str = ""
    name: str
    address: str
    capacity: int
    venue_type: str
    latitude: float
    longitude: float
    is_verified: bool
    avg_historical_attendance: Optional[int] = None


class VenueCreate(BaseModel):
    city_id: int
    district_id: Optional[int] = None
    name: str = Field(..., min_length=2, max_length=200)
    address: str = Field(default="", max_length=300)
    capacity: int = Field(..., ge=50, le=2000000)
    venue_type: str = Field(default="Public Ground", max_length=80)
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    is_verified: bool = False


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    description: str
    category: str
    venue_id: int
    venue_name: str = ""
    city_name: str = ""
    district_name: str = ""
    venue_capacity: int = 0
    latitude: float = 0.0
    longitude: float = 0.0
    event_date: date
    start_hour: int
    duration_hours: float
    predicted_attendance: Optional[int] = None
    actual_attendance: Optional[int] = None
    crowd_percentage: Optional[float] = None
    crowd_level: Optional[str] = None
    uncertainty_low: Optional[int] = None
    uncertainty_high: Optional[int] = None
    data_source: str


class EventCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=220)
    description: str = Field(default="", max_length=2000)
    category: str = Field(..., min_length=3, max_length=80)
    venue_id: int
    event_date: date
    start_hour: int = Field(default=18, ge=0, le=23)
    duration_hours: float = Field(default=3.0, ge=0.5, le=24.0)
    data_source: Literal["real_historical", "manual_observation", "synthetic_demo"] = "manual_observation"

    @field_validator("category")
    @classmethod
    def validate_category(cls, v: str) -> str:
        if v not in EVENT_CATEGORIES:
            raise ValueError(f"Category must be one of {EVENT_CATEGORIES}")
        return v


class EventObservationCreate(BaseModel):
    actual_attendance: int = Field(..., ge=0, le=3000000)
    notes: Optional[str] = Field(default=None, max_length=300)


class HourlyPoint(BaseModel):
    hour: int
    label: str
    estimated_attendance: int
    crowd_percentage: float
    crowd_level: str


class ModelMetricsSummary(BaseModel):
    estimated_attendance: Optional[int] = None
    crowd_percentage: Optional[float] = None
    mae: float
    rmse: float
    r2: float
    cv_r2: float = 0.0


class FeatureImportanceItem(BaseModel):
    feature: str
    importance: float


class DataSufficiencyInfo(BaseModel):
    total_records: int
    real_historical_count: int
    manual_observation_count: int
    synthetic_demo_count: int
    is_limited_real_data: bool
    warning_message: str


class EventDetailOut(EventOut):
    hourly_profile: List[HourlyPoint] = []
    peak_hours: List[str] = []
    less_crowded_recommendations: List[str] = []
    venue_history: List[dict] = []
    nearby_events: List[EventOut] = []
    data_sufficiency: Optional[DataSufficiencyInfo] = None


class PredictionRequest(BaseModel):
    state_id: Optional[int] = 1
    district_id: Optional[int] = None
    city_id: Optional[int] = None
    venue_id: Optional[int] = None
    district_name: Optional[str] = None
    city_name: Optional[str] = None
    venue_name: Optional[str] = None
    event_category: str
    venue_capacity: int = Field(..., ge=50, le=2000000)
    event_date: date
    time_of_day: int = Field(..., ge=0, le=23)
    event_duration_hours: float = Field(..., ge=0.5, le=24.0)
    historical_attendance: Optional[int] = Field(default=None, ge=0, le=3000000)
    model_type: Literal["random_forest", "gradient_boosting", "ensemble"] = "random_forest"
    save_prediction: bool = True
    event_title: Optional[str] = Field(default=None, max_length=220)

    @field_validator("event_category")
    @classmethod
    def validate_category(cls, v: str) -> str:
        if v not in EVENT_CATEGORIES:
            raise ValueError(f"event_category must be one of {EVENT_CATEGORIES}")
        return v


class PredictionResponse(BaseModel):
    prediction_id: Optional[int] = None
    model_used: str
    estimated_attendance: int
    venue_capacity: int
    crowd_percentage: float
    crowd_level: str
    uncertainty_low: int
    uncertainty_high: int
    confidence_note: str
    peak_hours: List[str]
    less_crowded_recommendations: List[str]
    hourly_profile: List[HourlyPoint]
    model_comparison: Dict[str, ModelMetricsSummary]
    feature_contributions: List[FeatureImportanceItem]
    data_sufficiency: DataSufficiencyInfo
    historical_baseline_used: int


class PredictionLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    state_name: str
    district_name: str
    city_name: str
    venue_name: str
    event_title: Optional[str]
    event_category: str
    venue_capacity: int
    event_date: date
    time_of_day: int
    event_duration_hours: float
    historical_avg_attendance: int
    model_used: str
    estimated_attendance: int
    crowd_percentage: float
    crowd_level: str
    uncertainty_low: int
    uncertainty_high: int
    created_at: datetime


class HistoricalRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    venue_id: Optional[int]
    city_name: str
    district_name: str
    venue_name: str
    event_category: str
    venue_capacity: int
    event_date: date
    day_of_week: int
    month: int
    time_of_day: int
    event_duration_hours: float
    actual_attendance: int
    crowd_percentage: float
    data_source: str
    notes: Optional[str]
    created_at: datetime


class HistoricalRecordCreate(BaseModel):
    venue_id: Optional[int] = None
    city_name: str = Field(..., min_length=2, max_length=120)
    district_name: str = Field(..., min_length=2, max_length=120)
    venue_name: str = Field(..., min_length=2, max_length=200)
    event_category: str
    venue_capacity: int = Field(..., ge=50, le=2000000)
    event_date: date
    time_of_day: int = Field(..., ge=0, le=23)
    event_duration_hours: float = Field(..., ge=0.5, le=24.0)
    actual_attendance: int = Field(..., ge=0, le=3000000)
    data_source: Literal["real_historical", "manual_observation", "synthetic_demo"] = "manual_observation"
    notes: Optional[str] = Field(default=None, max_length=300)

    @field_validator("event_category")
    @classmethod
    def validate_category(cls, v: str) -> str:
        if v not in EVENT_CATEGORIES:
            raise ValueError(f"event_category must be one of {EVENT_CATEGORIES}")
        return v


class ThresholdOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: Optional[int] = None
    level_name: str
    min_pct: float
    max_pct: Optional[float] = None
    color_hex: str
    sort_order: int


class ThresholdUpdateItem(BaseModel):
    level_name: Literal["LOW", "MODERATE", "HIGH", "VERY HIGH", "OVER CAPACITY"]
    min_pct: float = Field(..., ge=0)
    max_pct: Optional[float] = Field(default=None, ge=0)
    color_hex: str = Field(..., min_length=4, max_length=20)
    sort_order: int = Field(..., ge=1, le=5)


class ThresholdUpdateRequest(BaseModel):
    thresholds: List[ThresholdUpdateItem]
