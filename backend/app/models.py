from datetime import datetime, date
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship
from app.database import Base


class State(Base):
    __tablename__ = "states"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False, index=True)
    code = Column(String(10), unique=True, nullable=False)
    country = Column(String(80), default="India", nullable=False)

    districts = relationship("District", back_populates="state", cascade="all, delete-orphan")


class District(Base):
    __tablename__ = "districts"

    id = Column(Integer, primary_key=True, index=True)
    state_id = Column(Integer, ForeignKey("states.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False, index=True)
    region = Column(String(80), nullable=False, default="Karnataka")
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)

    state = relationship("State", back_populates="districts")
    cities = relationship("City", back_populates="district", cascade="all, delete-orphan")
    venues = relationship("Venue", back_populates="district", cascade="all, delete-orphan")


class City(Base):
    __tablename__ = "cities"

    id = Column(Integer, primary_key=True, index=True)
    district_id = Column(Integer, ForeignKey("districts.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False, index=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)

    district = relationship("District", back_populates="cities")
    venues = relationship("Venue", back_populates="city", cascade="all, delete-orphan")


class Venue(Base):
    __tablename__ = "venues"

    id = Column(Integer, primary_key=True, index=True)
    city_id = Column(Integer, ForeignKey("cities.id", ondelete="CASCADE"), nullable=False, index=True)
    district_id = Column(Integer, ForeignKey("districts.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(200), nullable=False, index=True)
    address = Column(String(300), nullable=False, default="")
    capacity = Column(Integer, nullable=False)
    venue_type = Column(String(80), nullable=False, default="Public Ground")
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    is_verified = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    city = relationship("City", back_populates="venues")
    district = relationship("District", back_populates="venues")
    events = relationship("Event", back_populates="venue", cascade="all, delete-orphan")
    historical_records = relationship("HistoricalAttendance", back_populates="venue")


class Event(Base):
    __tablename__ = "events"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(220), nullable=False, index=True)
    description = Column(Text, nullable=False, default="")
    category = Column(String(80), nullable=False, index=True)
    venue_id = Column(Integer, ForeignKey("venues.id", ondelete="CASCADE"), nullable=False, index=True)
    event_date = Column(Date, nullable=False, index=True)
    start_hour = Column(Integer, nullable=False, default=18)
    duration_hours = Column(Float, nullable=False, default=3.0)
    predicted_attendance = Column(Integer, nullable=True)
    actual_attendance = Column(Integer, nullable=True)
    crowd_percentage = Column(Float, nullable=True)
    crowd_level = Column(String(32), nullable=True, index=True)
    uncertainty_low = Column(Integer, nullable=True)
    uncertainty_high = Column(Integer, nullable=True)
    data_source = Column(String(40), nullable=False, default="synthetic_demo")
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    venue = relationship("Venue", back_populates="events")


class HistoricalAttendance(Base):
    __tablename__ = "historical_attendance"

    id = Column(Integer, primary_key=True, index=True)
    venue_id = Column(Integer, ForeignKey("venues.id", ondelete="SET NULL"), nullable=True, index=True)
    city_name = Column(String(120), nullable=False, index=True)
    district_name = Column(String(120), nullable=False, index=True)
    venue_name = Column(String(200), nullable=False, index=True)
    event_category = Column(String(80), nullable=False, index=True)
    venue_capacity = Column(Integer, nullable=False)
    event_date = Column(Date, nullable=False, index=True)
    day_of_week = Column(Integer, nullable=False)
    month = Column(Integer, nullable=False)
    time_of_day = Column(Integer, nullable=False)
    event_duration_hours = Column(Float, nullable=False)
    actual_attendance = Column(Integer, nullable=False)
    crowd_percentage = Column(Float, nullable=False)
    data_source = Column(String(40), nullable=False, default="synthetic_demo", index=True)
    notes = Column(String(300), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    venue = relationship("Venue", back_populates="historical_records")


class PredictionLog(Base):
    __tablename__ = "prediction_logs"

    id = Column(Integer, primary_key=True, index=True)
    state_name = Column(String(100), nullable=False, default="Karnataka")
    district_name = Column(String(120), nullable=False)
    city_name = Column(String(120), nullable=False)
    venue_name = Column(String(200), nullable=False)
    event_title = Column(String(220), nullable=True)
    event_category = Column(String(80), nullable=False)
    venue_capacity = Column(Integer, nullable=False)
    event_date = Column(Date, nullable=False)
    time_of_day = Column(Integer, nullable=False)
    event_duration_hours = Column(Float, nullable=False)
    historical_avg_attendance = Column(Integer, nullable=False)
    model_used = Column(String(40), nullable=False)
    estimated_attendance = Column(Integer, nullable=False)
    crowd_percentage = Column(Float, nullable=False)
    crowd_level = Column(String(32), nullable=False)
    uncertainty_low = Column(Integer, nullable=False)
    uncertainty_high = Column(Integer, nullable=False)
    peak_hours_json = Column(Text, nullable=False, default="[]")
    less_crowded_json = Column(Text, nullable=False, default="[]")
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class CrowdThreshold(Base):
    __tablename__ = "crowd_thresholds"

    id = Column(Integer, primary_key=True, index=True)
    level_name = Column(String(32), unique=True, nullable=False)
    min_pct = Column(Float, nullable=False)
    max_pct = Column(Float, nullable=True)
    color_hex = Column(String(20), nullable=False)
    sort_order = Column(Integer, nullable=False, default=1)


class MLModelRun(Base):
    __tablename__ = "ml_model_runs"

    id = Column(Integer, primary_key=True, index=True)
    model_name = Column(String(60), nullable=False)
    mae = Column(Float, nullable=False)
    rmse = Column(Float, nullable=False)
    r2_score = Column(Float, nullable=False)
    cv_r2_score = Column(Float, nullable=False)
    training_samples = Column(Integer, nullable=False)
    real_samples = Column(Integer, nullable=False, default=0)
    manual_samples = Column(Integer, nullable=False, default=0)
    synthetic_samples = Column(Integer, nullable=False, default=0)
    feature_importances_json = Column(Text, nullable=False, default="[]")
    trained_at = Column(DateTime, default=datetime.utcnow, nullable=False)
