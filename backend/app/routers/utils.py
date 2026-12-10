from typing import Dict, List, Optional
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.ml.engine import ml_engine
from app.models import CrowdThreshold, Event, HistoricalAttendance
from app.schemas import EventOut

DEFAULT_THRESHOLDS: List[dict] = [
    {"level_name": "LOW", "min_pct": 0.0, "max_pct": 40.0, "color_hex": "#22c55e", "sort_order": 1},
    {"level_name": "MODERATE", "min_pct": 40.0, "max_pct": 70.0, "color_hex": "#eab308", "sort_order": 2},
    {"level_name": "HIGH", "min_pct": 70.0, "max_pct": 90.0, "color_hex": "#f97316", "sort_order": 3},
    {"level_name": "VERY HIGH", "min_pct": 90.0, "max_pct": 100.0, "color_hex": "#ef4444", "sort_order": 4},
    {"level_name": "OVER CAPACITY", "min_pct": 100.0, "max_pct": None, "color_hex": "#991b1b", "sort_order": 5},
]


def get_thresholds_dicts(db: Session) -> List[dict]:
    """Load sorted crowd thresholds from DB, falling back to defaults if empty."""
    rows = db.query(CrowdThreshold).order_by(CrowdThreshold.sort_order.asc()).all()
    if not rows:
        return [dict(item) for item in DEFAULT_THRESHOLDS]
    return [
        {
            "id": row.id,
            "level_name": row.level_name,
            "min_pct": float(row.min_pct),
            "max_pct": float(row.max_pct) if row.max_pct is not None else None,
            "color_hex": row.color_hex,
            "sort_order": int(row.sort_order),
        }
        for row in rows
    ]


def event_to_out(event: Event, thresholds: Optional[List[dict]] = None) -> EventOut:
    """Serialize an Event ORM instance (with loaded venue/city/district) into EventOut."""
    venue = event.venue
    city = venue.city if venue else None
    district = venue.district if venue else None

    crowd_pct = event.crowd_percentage
    if crowd_pct is None and venue and venue.capacity:
        base_att = event.actual_attendance if event.actual_attendance is not None else event.predicted_attendance
        if base_att is not None:
            crowd_pct = round((base_att / venue.capacity) * 100.0, 2)

    crowd_level = event.crowd_level
    if thresholds is not None and crowd_pct is not None:
        crowd_level = ml_engine.classify_crowd(crowd_pct, thresholds)

    return EventOut(
        id=event.id,
        title=event.title,
        description=event.description,
        category=event.category,
        venue_id=event.venue_id,
        venue_name=venue.name if venue else "",
        city_name=city.name if city else "",
        district_name=district.name if district else "",
        venue_capacity=venue.capacity if venue else 0,
        latitude=venue.latitude if venue else 0.0,
        longitude=venue.longitude if venue else 0.0,
        event_date=event.event_date,
        start_hour=event.start_hour,
        duration_hours=event.duration_hours,
        predicted_attendance=event.predicted_attendance,
        actual_attendance=event.actual_attendance,
        crowd_percentage=crowd_pct,
        crowd_level=crowd_level,
        uncertainty_low=event.uncertainty_low,
        uncertainty_high=event.uncertainty_high,
        data_source=event.data_source,
    )


def get_venue_avg_attendance_map(db: Session, venue_ids: Optional[List[int]] = None) -> Dict[int, int]:
    """Return mapping of venue_id -> average historical attendance."""
    query = db.query(
        HistoricalAttendance.venue_id,
        func.avg(HistoricalAttendance.actual_attendance),
    ).filter(HistoricalAttendance.venue_id.isnot(None))
    if venue_ids is not None:
        if not venue_ids:
            return {}
        query = query.filter(HistoricalAttendance.venue_id.in_(venue_ids))
    rows = query.group_by(HistoricalAttendance.venue_id).all()
    return {int(v_id): int(round(avg_val)) for v_id, avg_val in rows if v_id is not None and avg_val is not None}
