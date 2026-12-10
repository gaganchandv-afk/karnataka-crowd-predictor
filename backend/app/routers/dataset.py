import csv
import io
from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.ml.engine import ml_engine
from app.models import HistoricalAttendance, Venue
from app.schemas import DATA_SOURCES, EVENT_CATEGORIES, HistoricalRecordCreate, HistoricalRecordOut

router = APIRouter(prefix="/api/dataset", tags=["Dataset"])
ml_router = APIRouter(prefix="/api/ml", tags=["ML"])

REQUIRED_CSV_COLUMNS = [
    "city_name",
    "district_name",
    "venue_name",
    "event_category",
    "venue_capacity",
    "event_date",
    "time_of_day",
    "event_duration_hours",
    "actual_attendance",
]


@router.get("/records")
def list_dataset_records(
    data_source: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    """List historical attendance records with filters, pagination, and source counts."""
    query = db.query(HistoricalAttendance)

    if data_source and data_source.strip():
        query = query.filter(HistoricalAttendance.data_source == data_source.strip())
    if category and category.strip():
        query = query.filter(HistoricalAttendance.event_category == category.strip())
    if city and city.strip():
        query = query.filter(HistoricalAttendance.city_name.ilike(f"%{city.strip()}%"))
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                HistoricalAttendance.venue_name.ilike(pattern),
                HistoricalAttendance.city_name.ilike(pattern),
                HistoricalAttendance.district_name.ilike(pattern),
                HistoricalAttendance.event_category.ilike(pattern),
                HistoricalAttendance.notes.ilike(pattern),
            )
        )

    total = query.count()
    records = (
        query.order_by(HistoricalAttendance.event_date.desc(), HistoricalAttendance.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    source_rows = (
        db.query(HistoricalAttendance.data_source, func.count(HistoricalAttendance.id))
        .group_by(HistoricalAttendance.data_source)
        .all()
    )
    source_counts = {src: 0 for src in DATA_SOURCES}
    for src, cnt in source_rows:
        source_counts[src] = int(cnt)

    return {
        "items": [HistoricalRecordOut.model_validate(r) for r in records],
        "total": total,
        "source_counts": source_counts,
    }


@router.post("/records", response_model=HistoricalRecordOut, status_code=status.HTTP_201_CREATED)
def create_dataset_record(payload: HistoricalRecordCreate, db: Session = Depends(get_db)):
    """Add a new historical or manual observation attendance record."""
    if payload.venue_id is not None:
        venue = db.query(Venue).filter(Venue.id == payload.venue_id).first()
        if not venue:
            raise HTTPException(status_code=404, detail=f"Venue with id {payload.venue_id} not found.")

    crowd_pct = round((payload.actual_attendance / payload.venue_capacity) * 100.0, 2)
    record = HistoricalAttendance(
        venue_id=payload.venue_id,
        city_name=payload.city_name.strip(),
        district_name=payload.district_name.strip(),
        venue_name=payload.venue_name.strip(),
        event_category=payload.event_category,
        venue_capacity=payload.venue_capacity,
        event_date=payload.event_date,
        day_of_week=payload.event_date.weekday(),
        month=payload.event_date.month,
        time_of_day=payload.time_of_day,
        event_duration_hours=payload.event_duration_hours,
        actual_attendance=payload.actual_attendance,
        crowd_percentage=crowd_pct,
        data_source=payload.data_source,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


@router.delete("/records/{record_id}")
def delete_dataset_record(record_id: int, db: Session = Depends(get_db)):
    """Delete a historical attendance record by ID."""
    record = db.query(HistoricalAttendance).filter(HistoricalAttendance.id == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail=f"Record with id {record_id} not found.")
    db.delete(record)
    db.commit()
    return {"deleted": True, "id": record_id}


@router.post("/import-csv")
async def import_csv_records(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Import historical attendance rows from an uploaded CSV file."""
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty.")

    try:
        text_data = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="CSV file must be UTF-8 encoded.")

    reader = csv.DictReader(io.StringIO(text_data))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV file has no header row.")

    headers = {col.strip() for col in reader.fieldnames if col}
    missing = [col for col in REQUIRED_CSV_COLUMNS if col not in headers]
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"Missing required CSV columns: {', '.join(missing)}",
        )

    valid_venue_ids = {vid for (vid,) in db.query(Venue.id).all()}
    inserted = 0
    errors: list[str] = []

    for row_idx, raw_row in enumerate(reader, start=2):
        row = {k.strip(): (v.strip() if isinstance(v, str) else v) for k, v in raw_row.items() if k}
        try:
            city_name = row.get("city_name", "")
            district_name = row.get("district_name", "")
            venue_name = row.get("venue_name", "")
            if not city_name or not district_name or not venue_name:
                raise ValueError("city_name, district_name, and venue_name are required.")

            category = row.get("event_category", "")
            if category not in EVENT_CATEGORIES:
                raise ValueError(f"Invalid event_category '{category}'.")

            capacity = int(row["venue_capacity"])
            if capacity < 50 or capacity > 2_000_000:
                raise ValueError("venue_capacity must be between 50 and 2,000,000.")

            ev_date = date.fromisoformat(row["event_date"])
            time_of_day = int(row["time_of_day"])
            if not (0 <= time_of_day <= 23):
                raise ValueError("time_of_day must be between 0 and 23.")

            duration = float(row["event_duration_hours"])
            if not (0.5 <= duration <= 24.0):
                raise ValueError("event_duration_hours must be between 0.5 and 24.0.")

            actual_att = int(row["actual_attendance"])
            if actual_att < 0 or actual_att > 3_000_000:
                raise ValueError("actual_attendance must be between 0 and 3,000,000.")

            data_source = row.get("data_source") or "real_historical"
            if data_source not in DATA_SOURCES:
                raise ValueError(f"Invalid data_source '{data_source}'.")

            venue_id_raw = row.get("venue_id")
            venue_id = None
            if venue_id_raw:
                parsed_vid = int(venue_id_raw)
                if parsed_vid in valid_venue_ids:
                    venue_id = parsed_vid

            crowd_pct = round((actual_att / capacity) * 100.0, 2)
            db.add(
                HistoricalAttendance(
                    venue_id=venue_id,
                    city_name=city_name,
                    district_name=district_name,
                    venue_name=venue_name,
                    event_category=category,
                    venue_capacity=capacity,
                    event_date=ev_date,
                    day_of_week=ev_date.weekday(),
                    month=ev_date.month,
                    time_of_day=time_of_day,
                    event_duration_hours=duration,
                    actual_attendance=actual_att,
                    crowd_percentage=crowd_pct,
                    data_source=data_source,
                    notes=row.get("notes") or None,
                )
            )
            inserted += 1
        except Exception as exc:
            errors.append(f"Row {row_idx}: {exc}")

    if inserted > 0:
        db.commit()

    return {"inserted": inserted, "errors": errors}


@router.get("/export-csv")
def export_csv_records(
    data_source: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Export historical attendance dataset as a downloadable CSV file."""
    query = db.query(HistoricalAttendance)
    if data_source and data_source.strip():
        query = query.filter(HistoricalAttendance.data_source == data_source.strip())
    if category and category.strip():
        query = query.filter(HistoricalAttendance.event_category == category.strip())

    rows = query.order_by(HistoricalAttendance.event_date.desc(), HistoricalAttendance.id.desc()).all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "id",
            "venue_id",
            "city_name",
            "district_name",
            "venue_name",
            "event_category",
            "venue_capacity",
            "event_date",
            "day_of_week",
            "month",
            "time_of_day",
            "event_duration_hours",
            "actual_attendance",
            "crowd_percentage",
            "data_source",
            "notes",
        ]
    )
    for r in rows:
        writer.writerow(
            [
                r.id,
                r.venue_id or "",
                r.city_name,
                r.district_name,
                r.venue_name,
                r.event_category,
                r.venue_capacity,
                r.event_date.isoformat(),
                r.day_of_week,
                r.month,
                r.time_of_day,
                r.event_duration_hours,
                r.actual_attendance,
                r.crowd_percentage,
                r.data_source,
                r.notes or "",
            ]
        )

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="karnataka_crowd_dataset.csv"'},
    )


@ml_router.get("/status")
def get_ml_status(db: Session = Depends(get_db)):
    """Return current ML engine training status, model metrics, and data sufficiency."""
    return ml_engine.get_status(db)


@ml_router.post("/train")
def trigger_ml_training(db: Session = Depends(get_db)):
    """Retrain all ML models on current historical attendance data and return updated status."""
    ml_engine.train_and_evaluate(db)
    return ml_engine.get_status(db)
