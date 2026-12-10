# Dataset & Provenance — Karnataka Local Event Crowd Level Predictor

This document describes the geographic hierarchy, event categories, verified venue hub model, data provenance rules, and CSV import/export schema used by the application.

---

## 1. Geographic Coverage: 31 Districts of Karnataka

Location entities follow a normalized 4-level hierarchy (`State` -> `District` -> `City` -> `Venue`) defined in `backend/app/models.py`:
- **Root State**: `Karnataka` (`code = "KA"`, `country = "India"`).
- **All 31 Districts**:
  1. Bagalkote
  2. Ballari
  3. Belagavi
  4. Bengaluru Rural
  5. Bengaluru Urban
  6. Bidar
  7. Chamarajanagar
  8. Chikkaballapura
  9. Chikkamagaluru
  10. Chitradurga
  11. Dakshina Kannada
  12. Davanagere
  13. Dharwad
  14. Gadag
  15. Hassan
  16. Haveri
  17. Kalaburagi
  18. Kodagu
  19. Kolar
  20. Koppal
  21. Mandya
  22. Mysuru
  23. Raichur
  24. Ramanagara
  25. Shivamogga
  26. Tumakuru
  27. Udupi
  28. Uttara Kannada
  29. Vijayapura
  30. Vijayanagara
  31. Yadgir

Each district stores `latitude`, `longitude`, and `region` metadata so the `/map` view (`GET /api/analytics/map`) can render district-level and venue-level overlays without external geocoding APIs.

### Multi-State Extensibility
Adding another Indian state requires only creating a `State` row via `POST /api/locations/states` and seeding/inserting its child `District`, `City`, and `Venue` rows. No database migrations or ML pipeline changes are needed.

---

## 2. Priority Verified Venue Hubs (`is_verified`)

The `venues` table (`Venue` in `backend/app/models.py`) distinguishes curated venue hubs from user-submitted locations via the `is_verified` boolean flag:
- **Priority Verified Hubs (`is_verified = True`)**: 10 core verified Karnataka venue hubs seeded across major cultural, sporting, exhibition, campus, and tourist centers with curated coordinates (`latitude`, `longitude`), `venue_type`, `address`, and reference `capacity`.
- **User-Added Venues (`is_verified = False`)**: Custom venues created through `POST /api/locations/venues` (`VenueCreate` defaults `is_verified` to `False`), immediately usable in event creation and ML predictions.

---

## 3. Supported Event Categories (`EVENT_CATEGORIES`)

Defined identically in `backend/app/schemas.py` and `frontend/src/utils/constants.js` (enforced by Pydantic field validators on `EventCreate`, `PredictionRequest`, and `HistoricalRecordCreate`):

1. `Festivals`
2. `Concerts`
3. `Sports events`
4. `College festivals`
5. `Exhibitions`
6. `Religious gatherings`
7. `Tourist attractions`
8. `Public events`

---

## 4. Strict Data Provenance (`DATA_SOURCES`)

To uphold scientific honesty in an academic AI & Data Science project, every record in `events` and `historical_attendance` carries a strict `data_source` tag (`DATA_SOURCES` in `backend/app/schemas.py` and `DATA_SOURCE_META` in `frontend/src/utils/constants.js`):

| `data_source` Value | UI Badge | Meaning & Origin |
|---|---|---|
| `real_historical` | **Real Historical** | Verified attendance figures sourced from real past event records or institutional logs. |
| `manual_observation` | **Manual Observation** | Field observations submitted in-app via `POST /api/events/{id}/observations`, `POST /api/events`, or `POST /api/dataset/records`. |
| `synthetic_demo` | **Synthetic Demo** | Seeded demonstration records generated to bootstrap the database and ML pipeline for educational/testing exploration. |

### Provenance Tracking Across the System
- **`ml_model_runs`**: Stores `training_samples`, `real_samples`, `manual_samples`, and `synthetic_samples` separately for every model run.
- **`DataSufficiencyInfo`**: Returned by `POST /api/predictions/predict` and `GET /api/events/{id}` with `is_limited_real_data` and `warning_message` whenever `real_historical` + `manual_observation` coverage is limited.
- **Never Masked**: Synthetic records are never relabeled as real data in exports, analytics, or UI badges.

---

## 5. CSV Import & Export Schema

Managed via the Dataset Management page (`/dataset`) and endpoints:
- **Import**: `POST /api/dataset/import-csv` (`multipart/form-data` with `file`)
- **Export**: `GET /api/dataset/export-csv`

### Input CSV Columns (Import)
Aligned with `HistoricalRecordCreate` (`backend/app/schemas.py`) and `HistoricalAttendance` (`backend/app/models.py`):

| Column | Required | Type / Constraints | Notes |
|---|---|---|---|
| `city_name` | Yes | String (`2..120` chars) | e.g., `Bengaluru`, `Mysuru` |
| `district_name` | Yes | String (`2..120` chars) | Must match Karnataka district naming |
| `venue_name` | Yes | String (`2..200` chars) | Venue display name |
| `event_category` | Yes | String (enum) | Must be one of the 8 `EVENT_CATEGORIES` |
| `venue_capacity` | Yes | Integer (`50..2,000,000`) | Venue capacity |
| `event_date` | Yes | Date (`YYYY-MM-DD`) | Used to derive `day_of_week` (`0..6`) and `month` (`1..12`) |
| `time_of_day` | Yes | Integer (`0..23`) | Start hour (24-hour clock) |
| `event_duration_hours` | Yes | Float (`0.5..24.0`) | Duration in hours |
| `actual_attendance` | Yes | Integer (`0..3,000,000`) | Observed attendance count |
| `data_source` | Optional | Enum | Defaults to `manual_observation`; allowed: `real_historical`, `manual_observation`, `synthetic_demo` |
| `notes` | Optional | String (`<= 300` chars) | Citation or field observation context |

### Exported CSV Columns (`HistoricalRecordOut`)
`GET /api/dataset/export-csv` exports all stored `historical_attendance` fields:
`id`, `venue_id`, `city_name`, `district_name`, `venue_name`, `event_category`, `venue_capacity`, `event_date`, `day_of_week`, `month`, `time_of_day`, `event_duration_hours`, `actual_attendance`, `crowd_percentage`, `data_source`, `notes`, `created_at`.
