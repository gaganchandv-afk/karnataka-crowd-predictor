from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db
from app.ml.engine import ml_engine

router = APIRouter(prefix="/api", tags=["Health"])


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    """Verify database connectivity and ML engine readiness."""
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Database connectivity check failed: {exc}")

    ml_status = ml_engine.get_status(db)
    return {
        "status": "ok",
        "database": "connected",
        "ml_engine": ml_status,
    }
