# Database Schema — Karnataka Local Event Crowd Level Predictor

The relational database is defined in `backend/app/models.py` using **SQLAlchemy 2.0** declarative models and managed with **Alembic** migrations. Local development defaults to SQLite (`sqlite:///./karnataka_crowd.db`), while production deployments use PostgreSQL via `DATABASE_URL` (`backend/app/config.py`).

---

## 1. Entity-Relationship Overview

```mermaid
erDiagram
    states ||--o{ districts : "contains"
    districts ||--o{ cities : "contains"
    districts ||--o{ venues : "hosts"
    cities ||--o{ venues : "contains"
    venues ||--o{ events : "hosts"
    venues ||--o{ historical_attendance : "recorded_at"

    states {
        int id PK
        string name UK
        string code UK
        string country
    }

    districts {
        int id PK
        int state_id FK
        string name
        string region
        float latitude
        float longitude
    }

    cities {
        int id PK
        int district_id FK
        string name
        float latitude
        float longitude
    }

    venues {
        int id PK
        int city_id FK
        int district_id FK
        string name
        string address
        int capacity
        string venue_type
        float latitude
        float longitude
        bool is_verified
        datetime created_at
    }

    events {
        int id PK
        string title
        text description
        string category
        int venue_id FK
        date event_date
        int start_hour
        float duration_hours
        int predicted_attendance
        int actual_attendance
        float crowd_percentage
        string crowd_level
        int uncertainty_low
        int uncertainty_high
        string data_source
        datetime created_at
    }

    historical_attendance {
        int id PK
        int venue_id FK
        string city_name
        string district_name
        string venue_name
        string event_category
        int venue_capacity
        date event_date
        int day_of_week
        int month
        int time_of_day
        float event_duration_hours
        int actual_attendance
        float crowd_percentage
        string data_source
        string notes
        datetime created_at
    }

    prediction_logs {
        int id PK
        string state_name
        string district_name
        string city_name
        string venue_name
        string event_title
        string event_category
        int venue_capacity
        date event_date
        int time_of_day
        float event_duration_hours
        int historical_avg_attendance
        string model_used
        int estimated_attendance
        float crowd_percentage
        string crowd_level
        int uncertainty_low
        int uncertainty_high
        text peak_hours_json
        text less_crowded_json
        datetime created_at
    }

    crowd_thresholds {
        int id PK
        string level_name UK
        float min_pct
        float max_pct
        string color_hex
        int sort_order
    }

    ml_model_runs {
        int id PK
        string model_name
        float mae
        float rmse
        float r2_score
        float cv_r2_score
        int training_samples
        int real_samples
        int manual_samples
        int synthetic_samples
        text feature_importances_json
        datetime trained_at
    }
```

---

## 2. Table Specifications (All 9 Tables)

### 2.1 `states` (`State`)
Top-level administrative unit enabling multi-state extensibility without schema changes.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `Integer` | Primary Key, Indexed | Surrogate identifier |
| `name` | `String(100)` | Unique, Not Null, Indexed | State name (e.g., `"Karnataka"`) |
| `code` | `String(10)` | Unique, Not Null | Short code (e.g., `"KA"`) |
| `country` | `String(80)` | Not Null, Default `"India"` | Country name |

- **Relationships**: `districts` -> `District` (`cascade="all, delete-orphan"`).

---

### 2.2 `districts` (`District`)
Stores the 31 districts of Karnataka (and any districts added for future states).

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `Integer` | Primary Key, Indexed | Surrogate identifier |
| `state_id` | `Integer` | FK `states.id` (`ON DELETE CASCADE`), Not Null, Indexed | Parent state |
| `name` | `String(120)` | Not Null, Indexed | District name |
| `region` | `String(80)` | Not Null, Default `"Karnataka"` | Administrative/geographic region |
| `latitude` | `Float` | Not Null | District centroid latitude |
| `longitude` | `Float` | Not Null | District centroid longitude |

- **Relationships**: `state` -> `State`; `cities` -> `City` (`cascade="all, delete-orphan"`); `venues` -> `Venue` (`cascade="all, delete-orphan"`).

---

### 2.3 `cities` (`City`)
Cities and towns belonging to a district.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `Integer` | Primary Key, Indexed | Surrogate identifier |
| `district_id` | `Integer` | FK `districts.id` (`ON DELETE CASCADE`), Not Null, Indexed | Parent district |
| `name` | `String(120)` | Not Null, Indexed | City/town name |
| `latitude` | `Float` | Not Null | City latitude |
| `longitude` | `Float` | Not Null | City longitude |

- **Relationships**: `district` -> `District`; `venues` -> `Venue` (`cascade="all, delete-orphan"`).

---

### 2.4 `venues` (`Venue`)
Event grounds, stadiums, auditoriums, campuses, and public spaces.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `Integer` | Primary Key, Indexed | Surrogate identifier |
| `city_id` | `Integer` | FK `cities.id` (`ON DELETE CASCADE`), Not Null, Indexed | Parent city |
| `district_id` | `Integer` | FK `districts.id` (`ON DELETE CASCADE`), Not Null, Indexed | Parent district |
| `name` | `String(200)` | Not Null, Indexed | Venue name |
| `address` | `String(300)` | Not Null, Default `""` | Street/area address |
| `capacity` | `Integer` | Not Null | Maximum crowd capacity (validated `50..2,000,000` in API) |
| `venue_type` | `String(80)` | Not Null, Default `"Public Ground"` | Venue classification |
| `latitude` | `Float` | Not Null | Map marker latitude |
| `longitude` | `Float` | Not Null | Map marker longitude |
| `is_verified` | `Boolean` | Not Null, Default `True` | `True` for seeded/verified hubs; defaults to `False` for user-created venues |
| `created_at` | `DateTime` | Not Null, Default `datetime.utcnow` | Creation timestamp (UTC) |

- **Relationships**: `city` -> `City`; `district` -> `District`; `events` -> `Event` (`cascade="all, delete-orphan"`); `historical_records` -> `HistoricalAttendance`.

---

### 2.5 `events` (`Event`)
Scheduled or past local events linked to a venue, storing both ML predictions and observed attendance.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `Integer` | Primary Key, Indexed | Surrogate identifier |
| `title` | `String(220)` | Not Null, Indexed | Event title |
| `description` | `Text` | Not Null, Default `""` | Event description |
| `category` | `String(80)` | Not Null, Indexed | One of the 8 `EVENT_CATEGORIES` |
| `venue_id` | `Integer` | FK `venues.id` (`ON DELETE CASCADE`), Not Null, Indexed | Host venue |
| `event_date` | `Date` | Not Null, Indexed | Event date |
| `start_hour` | `Integer` | Not Null, Default `18` | Start hour (`0..23`) |
| `duration_hours` | `Float` | Not Null, Default `3.0` | Duration in hours (`0.5..24.0`) |
| `predicted_attendance` | `Integer` | Nullable | ML-estimated attendance |
| `actual_attendance` | `Integer` | Nullable | Post-event observed attendance |
| `crowd_percentage` | `Float` | Nullable | `(attendance / capacity) * 100` |
| `crowd_level` | `String(32)` | Nullable, Indexed | `LOW`, `MODERATE`, `HIGH`, `VERY HIGH`, or `OVER CAPACITY` |
| `uncertainty_low` | `Integer` | Nullable | Lower bound of predicted range |
| `uncertainty_high` | `Integer` | Nullable | Upper bound of predicted range |
| `data_source` | `String(40)` | Not Null, Default `"synthetic_demo"` | `real_historical`, `manual_observation`, or `synthetic_demo` |
| `created_at` | `DateTime` | Not Null, Default `datetime.utcnow` | Creation timestamp (UTC) |

- **Relationships**: `venue` -> `Venue`.

---

### 2.6 `historical_attendance` (`HistoricalAttendance`)
Denormalized ML training & dataset management table storing labeled event attendance records and provenance metadata.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `Integer` | Primary Key, Indexed | Surrogate identifier |
| `venue_id` | `Integer` | FK `venues.id` (`ON DELETE SET NULL`), Nullable, Indexed | Optional link to `venues` (preserved as `NULL` if venue is deleted) |
| `city_name` | `String(120)` | Not Null, Indexed | City name used as ML feature |
| `district_name` | `String(120)` | Not Null, Indexed | District name |
| `venue_name` | `String(200)` | Not Null, Indexed | Venue name used as ML feature |
| `event_category` | `String(80)` | Not Null, Indexed | Event category |
| `venue_capacity` | `Integer` | Not Null | Venue capacity at event time |
| `event_date` | `Date` | Not Null, Indexed | Event date |
| `day_of_week` | `Integer` | Not Null | `0` (Monday) to `6` (Sunday) |
| `month` | `Integer` | Not Null | Calendar month (`1..12`) |
| `time_of_day` | `Integer` | Not Null | Event start hour (`0..23`) |
| `event_duration_hours` | `Float` | Not Null | Event duration in hours |
| `actual_attendance` | `Integer` | Not Null | Observed/target attendance (ML target `y`) |
| `crowd_percentage` | `Float` | Not Null | `(actual_attendance / venue_capacity) * 100` |
| `data_source` | `String(40)` | Not Null, Default `"synthetic_demo"`, Indexed | `real_historical`, `manual_observation`, or `synthetic_demo` |
| `notes` | `String(300)` | Nullable | Optional source/observation notes |
| `created_at` | `DateTime` | Not Null, Default `datetime.utcnow` | Creation timestamp (UTC) |

- **Relationships**: `venue` -> `Venue`.

---

### 2.7 `prediction_logs` (`PredictionLog`)
Audit log of predictions submitted through `/api/predictions/predict` when `save_prediction=true`.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `Integer` | Primary Key, Indexed | Surrogate identifier |
| `state_name` | `String(100)` | Not Null, Default `"Karnataka"` | State name |
| `district_name` | `String(120)` | Not Null | District name |
| `city_name` | `String(120)` | Not Null | City name |
| `venue_name` | `String(200)` | Not Null | Venue name |
| `event_title` | `String(220)` | Nullable | Optional event title |
| `event_category` | `String(80)` | Not Null | Event category |
| `venue_capacity` | `Integer` | Not Null | Capacity used for utilization % |
| `event_date` | `Date` | Not Null | Target event date |
| `time_of_day` | `Integer` | Not Null | Target hour (`0..23`) |
| `event_duration_hours` | `Float` | Not Null | Duration in hours |
| `historical_avg_attendance` | `Integer` | Not Null | Historical baseline feature passed to ML model |
| `model_used` | `String(40)` | Not Null | `random_forest`, `gradient_boosting`, or `ensemble` |
| `estimated_attendance` | `Integer` | Not Null | Predicted attendance |
| `crowd_percentage` | `Float` | Not Null | Predicted utilization % |
| `crowd_level` | `String(32)` | Not Null | Classified crowd level |
| `uncertainty_low` | `Integer` | Not Null | Lower prediction interval bound |
| `uncertainty_high` | `Integer` | Not Null | Upper prediction interval bound |
| `peak_hours_json` | `Text` | Not Null, Default `"[]"` | JSON array of peak hour labels |
| `less_crowded_json` | `Text` | Not Null, Default `"[]"` | JSON array of off-peak recommendations |
| `created_at` | `DateTime` | Not Null, Default `datetime.utcnow` | Prediction timestamp (UTC) |

---

### 2.8 `crowd_thresholds` (`CrowdThreshold`)
Stores user-configurable crowd level bands and UI colors, managed via `/api/settings/thresholds`.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `Integer` | Primary Key, Indexed | Surrogate identifier |
| `level_name` | `String(32)` | Unique, Not Null | `LOW`, `MODERATE`, `HIGH`, `VERY HIGH`, or `OVER CAPACITY` |
| `min_pct` | `Float` | Not Null | Lower percentage bound |
| `max_pct` | `Float` | Nullable | Upper percentage bound (`NULL` for unbounded `OVER CAPACITY`) |
| `color_hex` | `String(20)` | Not Null | Badge/chart hex color |
| `sort_order` | `Integer` | Not Null, Default `1` | Display/evaluation order (`1..5`) |

---

### 2.9 `ml_model_runs` (`MLModelRun`)
Tracks evaluation metrics, data provenance counts, and feature importances for each training execution.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `Integer` | Primary Key, Indexed | Surrogate identifier |
| `model_name` | `String(60)` | Not Null | Model identifier (e.g., `random_forest`, `gradient_boosting`) |
| `mae` | `Float` | Not Null | Mean Absolute Error on holdout test split |
| `rmse` | `Float` | Not Null | Root Mean Squared Error on holdout test split |
| `r2_score` | `Float` | Not Null | R² coefficient on holdout test split |
| `cv_r2_score` | `Float` | Not Null | Cross-validation R² score |
| `training_samples` | `Integer` | Not Null | Total rows used for training/evaluation |
| `real_samples` | `Integer` | Not Null, Default `0` | Count of `real_historical` rows |
| `manual_samples` | `Integer` | Not Null, Default `0` | Count of `manual_observation` rows |
| `synthetic_samples` | `Integer` | Not Null, Default `0` | Count of `synthetic_demo` rows |
| `feature_importances_json` | `Text` | Not Null, Default `"[]"` | JSON-serialized feature importance list |
| `trained_at` | `DateTime` | Not Null, Default `datetime.utcnow` | Training timestamp (UTC) |

---

## 3. Database Connection & Dialect Compatibility

Configured in `backend/app/config.py` and `backend/app/database.py`:
- **URL Normalization**: `Settings.normalized_database_url` automatically rewrites legacy `postgres://` URIs (used by some PaaS providers) to `postgresql://` for SQLAlchemy 2.0 compatibility.
- **SQLite Concurrency**: `check_same_thread=False` is applied only when `db_url.startswith("sqlite")`.
- **Connection Health**: `create_engine(..., pool_pre_ping=True)` prevents stale-connection failures on managed cloud PostgreSQL instances.

---

## 4. Alembic Migrations

Schema changes are versioned via Alembic inside `backend/`.

```bash
cd backend
source .venv/bin/activate

# Apply all migrations up to latest revision
alembic upgrade head

# Check current applied revision
alembic current

# Generate a new migration after editing app/models.py
alembic revision --autogenerate -m "describe_schema_change"

# Roll back one migration if needed
alembic downgrade -1
```

In production (`backend/render.yaml`), `alembic upgrade head` runs in the `startCommand` before launching `uvicorn` so the PostgreSQL schema is always synchronized on deploy.
