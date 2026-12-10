from datetime import date
from typing import Literal, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.ml.engine import ml_engine
from app.models import City, District, Event, HistoricalAttendance, Venue
from app.routers.utils import event_to_out, get_thresholds_dicts, get_venue_avg_attendance_map
from app.schemas import (
    EventCreate,
    EventDetailOut,
    EventObservationCreate,
    EventOut,
)

router = APIRouter(prefix="/api/events", tags=["Events"])


def _load_event_or_404(db: Session, event_id: int) -> Event:
    event = (
        db.query(Event)
        .options(
            joinedload(Event.venue).joinedload(Venue.city),
            joinedload(Event.venue).joinedload(Venue.district),
        )
        .filter(Event.id == event_id)
        .first()
    )
    if not event:
        raise HTTPException(status_code=404, detail=f"Event with id {event_id} not found.")
    return event


@router.get("")
def list_events(
    search: Optional[str] = Query(default=None),
    district_id: Optional[int] = Query(default=None),
    city_id: Optional[int] = Query(default=None),
    venue_id: Optional[int] = Query(default=None),
    category: Optional[str] = Query(default=None),
    crowd_level: Optional[str] = Query(default=None),
    date_from: Optional[date] = Query(default=None),
    date_to: Optional[date] = Query(default=None),
    sort_by: Literal["date_asc", "date_desc", "crowd_desc", "attendance_desc"] = Query(default="date_asc"),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    """Search, filter, sort, and paginate events with dynamic threshold classification."""
    thresholds = get_thresholds_dicts(db)

    query = (
        db.query(Event)
        .join(Venue, Event.venue_id == Venue.id)
        .join(City, Venue.city_id == City.id)
        .join(District, Venue.district_id == District.id)
        .options(
            joinedload(Event.venue).joinedload(Venue.city),
            joinedload(Event.venue).joinedload(Venue.district),
        )
    )

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Event.title.ilike(pattern),
                Event.description.ilike(pattern),
                Event.category.ilike(pattern),
                Venue.name.ilike(pattern),
                City.name.ilike(pattern),
                District.name.ilike(pattern),
            )
        )
    if district_id is not None:
        query = query.filter(Venue.district_id == district_id)
    if city_id is not None:
        query = query.filter(Venue.city_id == city_id)
    if venue_id is not None:
        query = query.filter(Event.venue_id == venue_id)
    if category and category.strip():
        query = query.filter(Event.category == category.strip())
    if date_from is not None:
        query = query.filter(Event.event_date >= date_from)
    if date_to is not None:
        query = query.filter(Event.event_date <= date_to)

    if sort_by == "date_desc":
        query = query.order_by(Event.event_date.desc(), Event.start_hour.desc(), Event.id.desc())
    elif sort_by == "crowd_desc":
        query = query.order_by(func.coalesce(Event.crowd_percentage, 0.0).desc(), Event.event_date.asc())
    elif sort_by == "attendance_desc":
        query = query.order_by(
            func.coalesce(Event.actual_attendance, Event.predicted_attendance, 0).desc(),
            Event.event_date.asc(),
        )
    else:
        query = query.order_by(Event.event_date.asc(), Event.start_hour.asc(), Event.id.asc())

    # Dynamically classify if crowd_level filter is requested so threshold edits always apply cleanly
    if crowd_level and crowd_level.strip():
        target_level = crowd_level.strip().upper()
        all_rows = query.all()
        matched = [
            out for ev in all_rows
            if (out := event_to_out(ev, thresholds)).crowd_level
            and out.crowd_level.upper() == target_level
        ]
        total = len(matched)
        items = matched[offset : offset + limit]
        return {"items": items, "total": total}

    total = query.count()
    events = query.offset(offset).limit(limit).all()
    items = [event_to_out(ev, thresholds) for ev in events]
    return {"items": items, "total": total}


@router.get("/{event_id}", response_model=EventDetailOut)
def get_event_detail(event_id: int, db: Session = Depends(get_db)):
    """Return full event details along with ML hourly profile, venue history, and nearby events."""
    event = _load_event_or_404(db, event_id)
    thresholds = get_thresholds_dicts(db)
    base_out = event_to_out(event, thresholds)

    venue = event.venue
    city = venue.city if venue else None
    district = venue.district if venue else None

    avg_map = get_venue_avg_attendance_map(db, [venue.id] if venue else [])
    historical_avg = avg_map.get(venue.id) if venue else None

    ml_payload = {
        "district_name": district.name if district else "Bengaluru Urban",
        "city_name": city.name if city else "Bengaluru",
        "venue_name": venue.name if venue else "Custom Venue",
        "venue_id": venue.id if venue else None,
        "event_category": event.category,
        "venue_capacity": venue.capacity if venue else 1000,
        "event_date": event.event_date,
        "time_of_day": event.start_hour,
        "event_duration_hours": event.duration_hours,
        "historical_attendance": historical_avg,
        "model_type": "random_forest",
        "event_title": event.title,
    }
    pred = ml_engine.predict(ml_payload, thresholds, db=db)

    history_rows = (
        db.query(HistoricalAttendance)
        .filter(HistoricalAttendance.venue_id == event.venue_id)
        .order_by(HistoricalAttendance.event_date.desc(), HistoricalAttendance.id.desc())
        .limit(10)
        .all()
    )
    venue_history = [
        {
            "id": h.id,
            "event_date": h.event_date.isoformat(),
            "event_category": h.event_category,
            "time_of_day": h.time_of_day,
            "event_duration_hours": h.event_duration_hours,
            "actual_attendance": h.actual_attendance,
            "crowd_percentage": h.crowd_percentage,
            "data_source": h.data_source,
            "notes": h.notes,
        }
        for h in history_rows
    ]

    nearby_query = (
        db.query(Event)
        .join(Venue, Event.venue_id == Venue.id)
        .options(
            joinedload(Event.venue).joinedload(Venue.city),
            joinedload(Event.venue).joinedload(Venue.district),
        )
        .filter(Event.id != event.id)
    )
    if district:
        nearby_query = nearby_query.filter(
            or_(Venue.district_id == district.id, Event.category == event.category)
        )
    else:
        nearby_query = nearby_query.filter(Event.category == event.category)

    nearby_rows = nearby_query.order_by(Event.event_date.asc()).limit(6).all()
    nearby_events = [event_to_out(ev, thresholds) for ev in nearby_rows]

    return EventDetailOut(
        **base_out.model_dump(),
        hourly_profile=pred.get("hourly_profile", []),
        peak_hours=pred.get("peak_hours", []),
        less_crowded_recommendations=pred.get("less_crowded_recommendations", []),
        venue_history=venue_history,
        nearby_events=nearby_events,
        data_sufficiency=pred.get("data_sufficiency") or ml_engine.get_data_sufficiency(db),
    )


@router.post("", response_model=EventOut, status_code=status.HTTP_201_CREATED)
def create_event(payload: EventCreate, db: Session = Depends(get_db)):
    """Create a new event and auto-predict crowd attendance using ml_engine."""
    venue = (
        db.query(Venue)
        .options(joinedload(Venue.city), joinedload(Venue.district))
        .filter(Venue.id == payload.venue_id)
        .first()
    )
    if not venue:
        raise HTTPException(status_code=404, detail=f"Venue with id {payload.venue_id} not found.")

    thresholds = get_thresholds_dicts(db)
    avg_map = get_venue_avg_attendance_map(db, [venue.id])

    pred = ml_engine.predict(
        {
            "district_name": venue.district.name if venue.district else "Bengaluru Urban",
            "city_name": venue.city.name if venue.city else "Bengaluru",
            "venue_name": venue.name,
            "venue_id": venue.id,
            "event_category": payload.category,
            "venue_capacity": venue.capacity,
            "event_date": payload.event_date,
            "time_of_day": payload.start_hour,
            "event_duration_hours": payload.duration_hours,
            "historical_attendance": avg_map.get(venue.id),
            "model_type": "random_forest",
            "event_title": payload.title,
        },
        thresholds,
        db=db,
    )

    event = Event(
        title=payload.title.strip(),
        description=payload.description.strip(),
        category=payload.category,
        venue_id=venue.id,
        event_date=payload.event_date,
        start_hour=payload.start_hour,
        duration_hours=payload.duration_hours,
        predicted_attendance=pred["estimated_attendance"],
        crowd_percentage=pred["crowd_percentage"],
        crowd_level=pred["crowd_level"],
        uncertainty_low=pred["uncertainty_low"],
        uncertainty_high=pred["uncertainty_high"],
        data_source=payload.data_source,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    event = _load_event_or_404(db, event.id)
    return event_to_out(event, thresholds)


@router.post("/{event_id}/observations", response_model=EventOut)
def log_event_observation(
    event_id: int,
    payload: EventObservationCreate,
    db: Session = Depends(get_db),
):
    """Log actual observed attendance for an event and record a manual_observation row."""
    event = _load_event_or_404(db, event_id)
    venue = event.venue
    if not venue:
        raise HTTPException(status_code=400, detail="Event is missing an associated venue.")

    thresholds = get_thresholds_dicts(db)
    crowd_pct = round((payload.actual_attendance / venue.capacity) * 100.0, 2) if venue.capacity > 0 else 0.0
    crowd_level = ml_engine.classify_crowd(crowd_pct, thresholds)

    event.actual_attendance = payload.actual_attendance
    event.crowd_percentage = crowd_pct
    event.crowd_level = crowd_level

    hist = HistoricalAttendance(
        venue_id=venue.id,
        city_name=venue.city.name if venue.city else "",
        district_name=venue.district.name if venue.district else "",
        venue_name=venue.name,
        event_category=event.category,
        venue_capacity=venue.capacity,
        event_date=event.event_date,
        day_of_week=event.event_date.weekday(),
        month=event.event_date.month,
        time_of_day=event.start_hour,
        event_duration_hours=event.duration_hours,
        actual_attendance=payload.actual_attendance,
        crowd_percentage=crowd_pct,
        data_source="manual_observation",
        notes=payload.notes or f"Observed attendance for {event.title}",
    )
    db.add(hist)
    db.commit()
    db.refresh(event)
    return event_to_out(event, thresholds)


@router.delete("/{event_id}")
def delete_event(event_id: int, db: Session = Depends(get_db)):
    """Delete an event by ID."""
    event = db.query(Event).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail=f"Event with id {event_id} not found.")
    db.delete(event)
    db.commit()
    return {"deleted": True, "id": event_id}
