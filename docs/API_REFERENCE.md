# REST API Reference — Karnataka Local Event Crowd Level Predictor

Base URL (local development): `http://127.0.0.1:8000`  
Interactive OpenAPI / Swagger UI: `http://127.0.0.1:8000/docs`

All endpoints, request payloads, and response schemas align with `docs/ARCHITECTURE.md`, `backend/app/schemas.py`, and `frontend/src/api/client.js`.

---

## 1. Shared Enumerations & Constants

- **`EVENT_CATEGORIES`**:
  `"Festivals"`, `"Concerts"`, `"Sports events"`, `"College festivals"`, `"Exhibitions"`, `"Religious gatherings"`, `"Tourist attractions"`, `"Public events"`
- **`DATA_SOURCES`**:
  `"real_historical"`, `"manual_observation"`, `"synthetic_demo"`
- **`model_type` (`PredictionRequest`)**:
  `"random_forest"` (default), `"gradient_boosting"`, `"ensemble"`
- **Crowd Levels (`ThresholdUpdateItem.level_name`)**:
  `"LOW"`, `"MODERATE"`, `"HIGH"`, `"VERY HIGH"`, `"OVER CAPACITY"`

---

## 2. Health Check

### `GET /api/health`
System, database connectivity, and ML model readiness probe (also used as `healthCheckPath` in `backend/render.yaml` and `Dockerfile` `HEALTHCHECK`).

---

## 3. Locations (`/api/locations`)

Supports the 4-level extensible hierarchy: `State` -> `District` -> `City` -> `Venue`.

### `GET /api/locations/states`
Returns `List[StateOut]`:
```json
[
  {
    "id": 1,
    "name": "Karnataka",
    "code": "KA",
    "country": "India"
  }
]
```

### `POST /api/locations/states`
Creates a new state for multi-state expansion.
- **Request Body (`StateCreate`)**:
  - `name` (`string`, `2..100` chars, required)
  - `code` (`string`, `2..10` chars, required)
  - `country` (`string`, max `80` chars, default `"India"`)
- **Response**: `StateOut`

### `GET /api/locations/districts`
- **Query Parameters**: `state_id` (`int`, optional, default `1` in frontend client)
- **Response (`List[DistrictOut]`)**:
  - `id`, `state_id`, `name`, `region`, `latitude`, `longitude`, `city_count`, `venue_count`

### `GET /api/locations/cities`
- **Query Parameters**: `district_id` (`int`, optional)
- **Response (`List[CityOut]`)**:
  - `id`, `district_id`, `district_name`, `name`, `latitude`, `longitude`, `venue_count`

### `GET /api/locations/venues`
- **Query Parameters**: Optional filters (`state_id`, `district_id`, `city_id`, `search`, etc.)
- **Response (`List[VenueOut]`)**:
  - `id`, `city_id`, `city_name`, `district_id`, `district_name`, `name`, `address`, `capacity`, `venue_type`, `latitude`, `longitude`, `is_verified`, `avg_historical_attendance` (`int | null`)

### `POST /api/locations/venues`
Creates a custom venue (`is_verified` defaults to `false`).
- **Request Body (`VenueCreate`)**:
  - `city_id` (`int`, required)
  - `district_id` (`int | null`, optional)
  - `name` (`string`, `2..200` chars, required)
  - `address` (`string`, max `300` chars, default `""`)
  - `capacity` (`int`, `50..2,000,000`, required)
  - `venue_type` (`string`, max `80` chars, default `"Public Ground"`)
  - `latitude` (`float`, `-90..90`, required)
  - `longitude` (`float`, `-180..180`, required)
  - `is_verified` (`bool`, default `false`)
- **Response**: `VenueOut`

---

## 4. Events (`/api/events`)

### `GET /api/events`
Lists events with optional filtering parameters.
- **Response (`List[EventOut]`)**:
  - `id`, `title`, `description`, `category`, `venue_id`, `venue_name`, `city_name`, `district_name`, `venue_capacity`, `latitude`, `longitude`, `event_date`, `start_hour`, `duration_hours`, `predicted_attendance`, `actual_attendance`, `crowd_percentage`, `crowd_level`, `uncertainty_low`, `uncertainty_high`, `data_source`

### `POST /api/events`
Creates a new event and runs initial crowd prediction.
- **Request Body (`EventCreate`)**:
  - `title` (`string`, `3..220` chars, required)
  - `description` (`string`, max `2000` chars, default `""`)
  - `category` (`string`, must be in `EVENT_CATEGORIES`, required)
  - `venue_id` (`int`, required)
  - `event_date` (`date`, `YYYY-MM-DD`, required)
  - `start_hour` (`int`, `0..23`, default `18`)
  - `duration_hours` (`float`, `0.5..24.0`, default `3.0`)
  - `data_source` (`"real_historical" | "manual_observation" | "synthetic_demo"`, default `"manual_observation"`)
- **Response**: `EventOut`

### `GET /api/events/{id}`
Returns full event intelligence (`EventDetailOut`), extending `EventOut` with:
- `hourly_profile`: `List[HourlyPoint]` (`hour`, `label`, `estimated_attendance`, `crowd_percentage`, `crowd_level`)
- `peak_hours`: `List[string]`
- `less_crowded_recommendations`: `List[string]`
- `venue_history`: `List[dict]`
- `nearby_events`: `List[EventOut]`
- `data_sufficiency`: `DataSufficiencyInfo | null`

### `POST /api/events/{id}/observations`
Logs post-event observed attendance (`manual_observation`) and updates event/historical records.
- **Request Body (`EventObservationCreate`)**:
  - `actual_attendance` (`int`, `0..3,000,000`, required)
  - `notes` (`string | null`, max `300` chars, optional)

### `DELETE /api/events/{id}`
Deletes an event record by ID.

---

## 5. Crowd Predictions (`/api/predictions`)

### `POST /api/predictions/predict`
Runs Scikit-learn attendance inference, uncertainty interval calculation, 24-hour profiling, and model comparison.
- **Request Body (`PredictionRequest`)**:
  - `state_id` (`int | null`, default `1`)
  - `district_id` (`int | null`, optional)
  - `city_id` (`int | null`, optional)
  - `venue_id` (`int | null`, optional)
  - `district_name` (`string | null`, optional)
  - `city_name` (`string | null`, optional)
  - `venue_name` (`string | null`, optional)
  - `event_category` (`string`, must be in `EVENT_CATEGORIES`, required)
  - `venue_capacity` (`int`, `50..2,000,000`, required)
  - `event_date` (`date`, `YYYY-MM-DD`, required)
  - `time_of_day` (`int`, `0..23`, required)
  - `event_duration_hours` (`float`, `0.5..24.0`, required)
  - `historical_attendance` (`int | null`, `0..3,000,000`, optional)
  - `model_type` (`"random_forest" | "gradient_boosting" | "ensemble"`, default `"random_forest"`)
  - `save_prediction` (`bool`, default `true`)
  - `event_title` (`string | null`, max `220` chars, optional)

- **Response (`PredictionResponse`)**:
  - `prediction_id` (`int | null`)
  - `model_used` (`string`)
  - `estimated_attendance` (`int`)
  - `venue_capacity` (`int`)
  - `crowd_percentage` (`float`)
  - `crowd_level` (`string`)
  - `uncertainty_low` (`int`)
  - `uncertainty_high` (`int`)
  - `confidence_note` (`string`)
  - `peak_hours` (`List[string]`)
  - `less_crowded_recommendations` (`List[string]`)
  - `hourly_profile` (`List[HourlyPoint]`)
  - `model_comparison` (`Dict[str, ModelMetricsSummary]`, where each entry has `estimated_attendance`, `crowd_percentage`, `mae`, `rmse`, `r2`, `cv_r2`)
  - `feature_contributions` (`List[FeatureImportanceItem]`, each with `feature`, `importance`)
  - `data_sufficiency` (`DataSufficiencyInfo`: `total_records`, `real_historical_count`, `manual_observation_count`, `synthetic_demo_count`, `is_limited_real_data`, `warning_message`)
  - `historical_baseline_used` (`int`)

### `GET /api/predictions/history`
- **Query Parameters**: `limit` (`int`, default `20`)
- **Response (`List[PredictionLogOut]`)**:
  - `id`, `state_name`, `district_name`, `city_name`, `venue_name`, `event_title`, `event_category`, `venue_capacity`, `event_date`, `time_of_day`, `event_duration_hours`, `historical_avg_attendance`, `model_used`, `estimated_attendance`, `crowd_percentage`, `crowd_level`, `uncertainty_low`, `uncertainty_high`, `created_at`

---

## 6. Analytics & Map (`/api/analytics`)

- `GET /api/analytics/dashboard` — Aggregate statewide KPIs, dataset provenance breakdown, category distribution, and model readiness for `/`.
- `GET /api/analytics/historical` — Filtered historical trends by district, category, and data source for `/analytics`.
- `GET /api/analytics/peak-hours` — 24-hour (`00:00`–`23:00`) crowd profiles and off-peak windows for `/peak-hours`.
- `GET /api/analytics/map` — District centroids, venue coordinates, and crowd utilization summaries for the Leaflet map on `/map`.

---

## 7. Dataset Management & ML Lifecycle (`/api/dataset`, `/api/ml`)

### `GET /api/dataset/records`
Lists historical attendance records (`List[HistoricalRecordOut]`) with optional query filters.

### `POST /api/dataset/records`
Adds a labeled attendance row (`HistoricalRecordCreate`) and computes `day_of_week`, `month`, and `crowd_percentage`.
- **Request Body (`HistoricalRecordCreate`)**:
  - `venue_id` (`int | null`, optional)
  - `city_name` (`string`, `2..120` chars, required)
  - `district_name` (`string`, `2..120` chars, required)
  - `venue_name` (`string`, `2..200` chars, required)
  - `event_category` (`string`, must be in `EVENT_CATEGORIES`, required)
  - `venue_capacity` (`int`, `50..2,000,000`, required)
  - `event_date` (`date`, `YYYY-MM-DD`, required)
  - `time_of_day` (`int`, `0..23`, required)
  - `event_duration_hours` (`float`, `0.5..24.0`, required)
  - `actual_attendance` (`int`, `0..3,000,000`, required)
  - `data_source` (`"real_historical" | "manual_observation" | "synthetic_demo"`, default `"manual_observation"`)
  - `notes` (`string | null`, max `300` chars, optional)
- **Response**: `HistoricalRecordOut`

### `DELETE /api/dataset/records/{id}`
Deletes a historical attendance record by ID.

### `POST /api/dataset/import-csv`
- **Content-Type**: `multipart/form-data`
- **Form Field**: `file` (`.csv` matching `docs/DATASET.md`)

### `GET /api/dataset/export-csv`
Downloads all `historical_attendance` records as a CSV file (`text/csv`).

### `GET /api/ml/status`
Returns current ML model readiness, latest `MLModelRun` metrics (`mae`, `rmse`, `r2_score`, `cv_r2_score`), sample provenance counts, and feature importances.

### `POST /api/ml/train`
Retrains both `RandomForestRegressor` and `GradientBoostingRegressor` on current `historical_attendance` rows, saves updated `joblib` artifacts to `ML_ARTIFACTS_DIR`, and logs a new `MLModelRun`.

---

## 8. Threshold Settings (`/api/settings/thresholds`)

### `GET /api/settings/thresholds`
Returns `List[ThresholdOut]` (`id`, `level_name`, `min_pct`, `max_pct`, `color_hex`, `sort_order`).

### `PUT /api/settings/thresholds`
Updates the 5 crowd classification bands.
- **Request Body (`ThresholdUpdateRequest`)**:
  - `thresholds`: `List[ThresholdUpdateItem]`, each containing:
    - `level_name`: `"LOW" | "MODERATE" | "HIGH" | "VERY HIGH" | "OVER CAPACITY"`
    - `min_pct`: `float >= 0`
    - `max_pct`: `float >= 0 | null`
    - `color_hex`: `string` (`4..20` chars)
    - `sort_order`: `int` (`1..5`)
- **Response**: `List[ThresholdOut]`
