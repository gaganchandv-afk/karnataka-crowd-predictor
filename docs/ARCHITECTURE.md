# System Architecture — Karnataka Local Event Crowd Level Predictor

## 1. High-Level Overview
The **Karnataka Local Event Crowd Level Predictor** is a full-stack, API-key-free AI/ML web application designed as a third-year Artificial Intelligence & Data Science mini project. It combines a FastAPI REST backend, a Scikit-learn machine learning engine (Random Forest Regressor & Gradient Boosting Regressor), a relational database (SQLite for local dev, PostgreSQL for production via SQLAlchemy + Alembic), and an interactive React + Vite + Tailwind CSS + Framer Motion + Recharts + Leaflet frontend.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Frontend (React + Vite + Tailwind)                   │
│  9 Pages • Framer Motion • Recharts • Leaflet (OpenStreetMap)           │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ HTTP / REST (JSON + CSV)
┌───────────────────────────────────▼─────────────────────────────────────┐
│                      Backend API (Python + FastAPI)                     │
│  Locations • Events • Predictions • Analytics • Dataset • Settings      │
├───────────────────────────────────┬─────────────────────────────────────┤
│   ML Engine (Scikit-learn)        │   ORM & Migrations                  │
│   • RandomForestRegressor         │   • SQLAlchemy 2.0                  │
│   • GradientBoostingRegressor     │   • Alembic                         │
│   • Joblib artifact persistence   │   • PostgreSQL (prod) / SQLite (dev)│
└───────────────────────────────────┴─────────────────────────────────────┘
```

## 2. Multi-State Extensibility
Location entities follow a normalized 4-level hierarchy:
`State` -> `District` -> `City` -> `Venue`
All 31 districts of Karnataka are seeded under `State(name="Karnataka", code="KA")`. Adding any other Indian state requires only inserting a new `State` row and its child districts/cities/venues—no schema or ML pipeline code changes are required.

## 3. Core API Endpoints
- `GET /api/health` — System, DB, and ML model readiness probe
- `GET /api/locations/states`, `GET /api/locations/districts`, `GET /api/locations/cities`, `GET/POST /api/locations/venues`
- `GET/POST /api/events`, `GET/DELETE /api/events/{id}`, `POST /api/events/{id}/observations`
- `POST /api/predictions/predict`, `GET /api/predictions/history`
- `GET /api/analytics/dashboard`, `GET /api/analytics/historical`, `GET /api/analytics/peak-hours`, `GET /api/analytics/map`
- `GET/POST /api/dataset/records`, `DELETE /api/dataset/records/{id}`, `POST /api/dataset/import-csv`, `GET /api/dataset/export-csv`
- `GET /api/ml/status`, `POST /api/ml/train`
- `GET/PUT /api/settings/thresholds`

## 4. Machine Learning Pipeline
- **Features**: `city`, `venue_name`, `event_category`, `venue_capacity`, `day_of_week`, `month`, `is_weekend`, `time_of_day`, `event_duration_hours`, `historical_avg_attendance`.
- **Preprocessing**: `ColumnTransformer` with `OneHotEncoder(handle_unknown="ignore")` for categorical columns and `StandardScaler` for numeric columns.
- **Models**: `RandomForestRegressor` and `GradientBoostingRegressor` evaluated on an 80/20 split + cross-validation using MAE, RMSE, and R².
- **Uncertainty**: Random Forest per-tree prediction spread (10th–90th percentile / `±1.28σ`) and Gradient Boosting residual quantiles.
- **Hourly Inference**: Evaluates the trained pipeline across hours `00:00`–`23:00` to identify peak congestion hours and recommend lower-crowd windows.
- **Data Provenance**: Every record is explicitly tagged `real_historical`, `manual_observation`, or `synthetic_demo`. When real/manual observations are limited, the API and UI explicitly surface a data-sufficiency warning.

## 5. Crowd Classification
`crowd_percentage = (estimated_attendance / venue_capacity) * 100`
Default configurable thresholds:
- `0% – 25%`: `LOW`
- `25.01% – 50%`: `MODERATE`
- `50.01% – 75%`: `HIGH`
- `75.01% – 100%`: `VERY HIGH`
- `> 100%`: `OVER CAPACITY`
