from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import Base, SessionLocal, engine
from app.ml.engine import ml_engine
from app.routers import (
    analytics,
    dataset,
    events,
    health,
    locations,
    predictions,
    settings as settings_router,
)
from app.seed import seed_database

app_settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize database schema, seed data if enabled, and load/train ML models."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if app_settings.auto_seed:
            seed_database(db)
        ml_engine.load_or_train(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=app_settings.app_name,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=app_settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(locations.router)
app.include_router(events.router)
app.include_router(predictions.router)
app.include_router(analytics.router)
app.include_router(dataset.router)
app.include_router(dataset.ml_router)
app.include_router(settings_router.router)


@app.get("/")
def root():
    """Root metadata endpoint."""
    return {
        "name": app_settings.app_name,
        "status": "running",
        "docs": "/docs",
        "health": "/api/health",
    }
