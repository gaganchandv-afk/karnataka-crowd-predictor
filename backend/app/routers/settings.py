from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.ml.engine import ml_engine
from app.models import CrowdThreshold, Event
from app.routers.utils import DEFAULT_THRESHOLDS, get_thresholds_dicts
from app.schemas import ThresholdOut, ThresholdUpdateRequest

router = APIRouter(prefix="/api/settings", tags=["Settings"])

EXPECTED_LEVEL_ORDER = ["LOW", "MODERATE", "HIGH", "VERY HIGH", "OVER CAPACITY"]


@router.get("/thresholds", response_model=List[ThresholdOut])
def get_thresholds(db: Session = Depends(get_db)):
    """Return sorted crowd threshold levels."""
    rows = db.query(CrowdThreshold).order_by(CrowdThreshold.sort_order.asc()).all()
    if not rows:
        return [ThresholdOut(**item) for item in DEFAULT_THRESHOLDS]
    return rows


@router.put("/thresholds", response_model=List[ThresholdOut])
def update_thresholds(payload: ThresholdUpdateRequest, db: Session = Depends(get_db)):
    """Validate 5 contiguous crowd thresholds, persist them, and reclassify existing events."""
    items = sorted(payload.thresholds, key=lambda t: t.sort_order)

    if len(items) != 5:
        raise HTTPException(
            status_code=422,
            detail="Exactly 5 thresholds (LOW, MODERATE, HIGH, VERY HIGH, OVER CAPACITY) are required.",
        )

    level_names = [t.level_name for t in items]
    if level_names != EXPECTED_LEVEL_ORDER:
        raise HTTPException(
            status_code=422,
            detail=f"Thresholds must follow sort_order 1..5 in exact order: {EXPECTED_LEVEL_ORDER}",
        )

    if [t.sort_order for t in items] != [1, 2, 3, 4, 5]:
        raise HTTPException(status_code=422, detail="Threshold sort_order values must be 1, 2, 3, 4, 5.")

    if abs(items[0].min_pct - 0.0) > 1e-6:
        raise HTTPException(status_code=422, detail="LOW threshold must start at min_pct = 0.")

    for i in range(4):
        curr = items[i]
        nxt = items[i + 1]
        if curr.max_pct is None:
            raise HTTPException(
                status_code=422,
                detail=f"Threshold '{curr.level_name}' must define a numeric max_pct.",
            )
        if curr.max_pct <= curr.min_pct:
            raise HTTPException(
                status_code=422,
                detail=f"Threshold '{curr.level_name}' max_pct must be greater than min_pct.",
            )
        gap = round(nxt.min_pct - curr.max_pct, 6)
        if gap < -1e-6 or gap > 0.02 + 1e-6:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"Thresholds must be contiguous without gaps or overlaps: '{curr.level_name}' max_pct "
                    f"({curr.max_pct}) must meet '{nxt.level_name}' min_pct ({nxt.min_pct})."
                ),
            )

    last = items[-1]
    if last.max_pct is not None and last.max_pct <= last.min_pct:
        raise HTTPException(
            status_code=422,
            detail="OVER CAPACITY max_pct must be None or greater than min_pct.",
        )

    existing_by_name = {
        row.level_name: row for row in db.query(CrowdThreshold).all()
    }
    for item in items:
        row = existing_by_name.get(item.level_name)
        if row:
            row.min_pct = item.min_pct
            row.max_pct = item.max_pct
            row.color_hex = item.color_hex
            row.sort_order = item.sort_order
        else:
            db.add(
                CrowdThreshold(
                    level_name=item.level_name,
                    min_pct=item.min_pct,
                    max_pct=item.max_pct,
                    color_hex=item.color_hex,
                    sort_order=item.sort_order,
                )
            )
    db.flush()

    updated_dicts = get_thresholds_dicts(db)
    events = db.query(Event).filter(Event.crowd_percentage.isnot(None)).all()
    for ev in events:
        ev.crowd_level = ml_engine.classify_crowd(float(ev.crowd_percentage), updated_dicts)

    db.commit()
    return db.query(CrowdThreshold).order_by(CrowdThreshold.sort_order.asc()).all()
