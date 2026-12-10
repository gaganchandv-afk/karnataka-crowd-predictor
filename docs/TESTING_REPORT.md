# Testing & Verification Report — Karnataka Local Event Crowd Level Predictor

## 1. Test Scope & Environment
- **Backend Runtime**: Python 3.13.15 (`backend/.venv`) with FastAPI, SQLAlchemy, Alembic, Scikit-learn, Pandas, NumPy, Joblib, and Pytest.
- **Frontend Runtime**: Node.js 26.14.0 (`npm`), React 18, Vite 7.3.8, Tailwind CSS, Framer Motion, Recharts, React-Leaflet.
- **Test Database**: Isolated temporary SQLite database per pytest module (`tmp_path_factory`) + live local SQLite database (`karnataka_crowd.db`) initialized via `alembic upgrade head`.

## 2. Automated Backend API & ML Integration Tests (`pytest`)
Command executed:
```bash
cd backend
.venv/bin/python -m pytest -v
```
Result: **9 passed, 0 failed** (5.22s).

| Test Case | Coverage | Status |
|---|---|---|
| `test_health` | `GET /api/health`, DB connectivity (`SELECT 1`), ML engine readiness | PASSED |
| `test_locations_states_and_31_districts` | `GET /api/locations/states`, `POST /api/locations/states`, all 31 Karnataka districts | PASSED |
| `test_locations_cities_and_venues` | Cascading city/venue queries across 10 priority cities, venue creation (`POST /api/locations/venues`) | PASSED |
| `test_events_search_filter_and_sort` | `GET /api/events` search, district/city/category/crowd_level/date filtering, sorting | PASSED |
| `test_event_create_detail_observation_and_delete` | `POST /api/events` auto-ML prediction, `GET /api/events/{id}` hourly profile, `POST /api/events/{id}/observations` (`manual_observation` logging), `DELETE /api/events/{id}` | PASSED |
| `test_predictions_and_model_comparison` | `POST /api/predictions/predict` across `random_forest`, `gradient_boosting`, and `ensemble`; uncertainty intervals; peak & off-peak hours; `GET /api/predictions/history` | PASSED |
| `test_analytics_endpoints` | `/api/analytics/dashboard`, `/api/analytics/historical`, `/api/analytics/peak-hours` (24h & 7×24 heatmap), `/api/analytics/map` | PASSED |
| `test_dataset_crud_csv_and_ml_train` | `GET/POST/DELETE /api/dataset/records`, CSV export, CSV import, `GET /api/ml/status`, `POST /api/ml/train` | PASSED |
| `test_settings_thresholds_validation_and_reclassification` | Contiguity validation (`422` on gaps), `PUT /api/settings/thresholds`, automatic event reclassification, threshold restore | PASSED |

## 3. Database Migration & Seed Verification
Commands executed:
```bash
cd backend
.venv/bin/alembic upgrade head
.venv/bin/python -m app.seed
```
Observed results:
- Alembic migration `001_initial_schema` applied cleanly to SQLite.
- Seeded: `1` state (`Karnataka`, `KA`), `31` districts, `31` cities, `54` verified venues, `5` configurable crowd thresholds, `450` historical records (`35` `real_historical`, `15` `manual_observation`, `400` `synthetic_demo`), and `32` events.
- Persisted ML artifacts in `backend/ml_artifacts/`: `rf_pipeline.joblib`, `gb_pipeline.joblib`, `model_metadata.json`.

## 4. Machine Learning Evaluation Metrics (Observed on 450 Seeded Records)
From `backend/ml_artifacts/model_metadata.json`:
- **Random Forest Regressor** (`n_estimators=150`, `max_depth=16`):
  - MAE: `1906.53`
  - RMSE: `3179.77`
  - Test R²: `0.9192`
  - 5-Fold CV R²: `0.9171`
- **Gradient Boosting Regressor** (`n_estimators=150`, `learning_rate=0.08`, `max_depth=5`):
  - MAE: `1693.59`
  - RMSE: `2870.78`
  - Test R²: `0.9342`
  - 5-Fold CV R²: `0.9048`

> **Transparency Note**: Because 400 of the 450 initial records are deterministic `synthetic_demo` entries (with 35 `real_historical` and 15 `manual_observation`), `data_sufficiency.is_limited_real_data` evaluates to `True` and the API/UI explicitly cautions users that metrics reflect the seeded demonstration distribution until larger real telemetry datasets are imported.

## 5. Frontend Production Build Verification
Command executed:
```bash
cd frontend
npm run build
```
Result: **Succeeded in 1.42s** (`2414 modules transformed`, zero errors):
- `dist/index.html` (`0.87 kB`)
- `dist/assets/index-WRBcqTDv.css` (`51.74 kB`)
- `dist/assets/index-DrxnppCB.js` (`1,115.57 kB`)

## 6. Defects Identified & Fixed During Testing
1. **`CrowdMLEngine` artifact path override bug**: `rf_path`, `gb_path`, and `meta_path` were cached in `__init__`, causing `ml_engine.artifacts_dir` overrides in tests to write to an uncreated path. Converted them to dynamic `@property` attributes in `app/ml/engine.py`.
2. **Threshold contiguity validation bug**: `settings.py` rejected `0.01%` band boundaries (e.g., `25.0` -> `25.01`) used by default thresholds. Updated `app/routers/settings.py` to accept contiguous non-overlapping boundaries within `0.0`–`0.02%`.
3. **Map marker crowd metric fallback**: Updated `KarnatakaMap.jsx` to read `latest_crowd_percentage` and `latest_crowd_level` returned by `/api/analytics/map` for venues without an active upcoming event.
4. **PostCSS dependency version**: Updated `frontend/package.json` from invalid `postcss@^10.4.20` to `postcss@^8.4.49` before `npm install`.

## 7. Local Server Startup & Deployment Readiness Notes
- Both `uvicorn app.main:app --host 127.0.0.1 --port 8000` and `npx vite preview --host 127.0.0.1 --port 4173` booted cleanly in local verification.
- Outbound cloud deployment to Vercel/Render/Railway was **not** executed automatically because no cloud hosting account or CLI credentials are configured in this environment; all deployment manifests (`Dockerfile`, `Procfile`, `render.yaml`, `vercel.json`) and step-by-step instructions in `docs/DEPLOYMENT.md` are prepared for user deployment.
