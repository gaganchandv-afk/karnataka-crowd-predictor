import json
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.ml.engine import ml_engine
from app.models import City, District, PredictionLog, State, Venue
from app.routers.utils import get_thresholds_dicts, get_venue_avg_attendance_map
from app.schemas import PredictionLogOut, PredictionRequest, PredictionResponse

router = APIRouter(prefix="/api/predictions", tags=["Predictions"])


@router.post("/predict", response_model=PredictionResponse)
def run_prediction(req: PredictionRequest, db: Session = Depends(get_db)):
    """Resolve location names, invoke ML prediction, and optionally persist PredictionLog."""
    resolved_district = req.district_name.strip() if req.district_name else None
    resolved_city = req.city_name.strip() if req.city_name else None
    resolved_venue = req.venue_name.strip() if req.venue_name else None
    historical_baseline = req.historical_attendance

    if req.venue_id is not None:
        venue = (
            db.query(Venue)
            .options(joinedload(Venue.city), joinedload(Venue.district))
            .filter(Venue.id == req.venue_id)
            .first()
        )
        if not venue:
            raise HTTPException(status_code=404, detail=f"Venue with id {req.venue_id} not found.")
        resolved_venue = resolved_venue or venue.name
        resolved_city = resolved_city or (venue.city.name if venue.city else None)
        resolved_district = resolved_district or (venue.district.name if venue.district else None)
        if historical_baseline is None:
            avg_map = get_venue_avg_attendance_map(db, [venue.id])
            historical_baseline = avg_map.get(venue.id)

    if req.city_id is not None:
        city = db.query(City).options(joinedload(City.district)).filter(City.id == req.city_id).first()
        if not city:
            raise HTTPException(status_code=404, detail=f"City with id {req.city_id} not found.")
        resolved_city = resolved_city or city.name
        resolved_district = resolved_district or (city.district.name if city.district else None)

    if req.district_id is not None:
        district = db.query(District).filter(District.id == req.district_id).first()
        if not district:
            raise HTTPException(status_code=404, detail=f"District with id {req.district_id} not found.")
        resolved_district = resolved_district or district.name

    resolved_district = resolved_district or "Bengaluru Urban"
    resolved_city = resolved_city or "Bengaluru"
    resolved_venue = resolved_venue or "Custom Venue"

    state_name = "Karnataka"
    if req.state_id is not None:
        state = db.query(State).filter(State.id == req.state_id).first()
        if state:
            state_name = state.name

    thresholds = get_thresholds_dicts(db)
    payload = {
        "district_name": resolved_district,
        "city_name": resolved_city,
        "venue_name": resolved_venue,
        "venue_id": req.venue_id,
        "event_category": req.event_category,
        "venue_capacity": req.venue_capacity,
        "event_date": req.event_date,
        "time_of_day": req.time_of_day,
        "event_duration_hours": req.event_duration_hours,
        "historical_attendance": historical_baseline,
        "model_type": req.model_type,
        "event_title": req.event_title,
    }
    result = ml_engine.predict(payload, thresholds, db=db)

    prediction_id = None
    if req.save_prediction:
        log = PredictionLog(
            state_name=state_name,
            district_name=resolved_district,
            city_name=resolved_city,
            venue_name=resolved_venue,
            event_title=req.event_title,
            event_category=req.event_category,
            venue_capacity=req.venue_capacity,
            event_date=req.event_date,
            time_of_day=req.time_of_day,
            event_duration_hours=req.event_duration_hours,
            historical_avg_attendance=int(result["historical_baseline_used"]),
            model_used=result["model_used"],
            estimated_attendance=int(result["estimated_attendance"]),
            crowd_percentage=float(result["crowd_percentage"]),
            crowd_level=result["crowd_level"],
            uncertainty_low=int(result["uncertainty_low"]),
            uncertainty_high=int(result["uncertainty_high"]),
            peak_hours_json=json.dumps(result.get("peak_hours", [])),
            less_crowded_json=json.dumps(result.get("less_crowded_recommendations", [])),
        )
        db.add(log)
        db.commit()
        db.refresh(log)
        prediction_id = log.id

    return PredictionResponse(
        prediction_id=prediction_id,
        model_used=result["model_used"],
        estimated_attendance=result["estimated_attendance"],
        venue_capacity=result["venue_capacity"],
        crowd_percentage=result["crowd_percentage"],
        crowd_level=result["crowd_level"],
        uncertainty_low=result["uncertainty_low"],
        uncertainty_high=result["uncertainty_high"],
        confidence_note=result["confidence_note"],
        peak_hours=result["peak_hours"],
        less_crowded_recommendations=result["less_crowded_recommendations"],
        hourly_profile=result["hourly_profile"],
        model_comparison=result["model_comparison"],
        feature_contributions=result["feature_contributions"],
        data_sufficiency=result["data_sufficiency"],
        historical_baseline_used=result["historical_baseline_used"],
    )


@router.get("/history", response_model=List[PredictionLogOut])
def get_prediction_history(
    limit: int = Query(default=20, ge=1, le=200),
    db: Session = Depends(get_db),
):
    """Return recent saved prediction logs."""
    return (
        db.query(PredictionLog)
        .order_by(PredictionLog.created_at.desc(), PredictionLog.id.desc())
        .limit(limit)
        .all()
    )
