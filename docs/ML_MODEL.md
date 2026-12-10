# Machine Learning Pipeline — Karnataka Local Event Crowd Level Predictor

The ML engine predicts numerical event attendance (`estimated_attendance`), capacity utilization (`crowd_percentage`), uncertainty bounds (`uncertainty_low`, `uncertainty_high`), and 24-hour congestion curves entirely offline/in-process using **Scikit-learn** (`>=1.5.2`), **Pandas** (`>=2.2.3`), **NumPy** (`>=2.1.0`), and **Joblib** (`>=1.4.2`). No external AI/LLM/forecasting API keys are used.

---

## 1. Problem Formulation

- **Task Type**: Supervised tabular regression predicting continuous integer attendance $\hat{y} \ge 0$ (`actual_attendance` in `historical_attendance`).
- **Post-Processing Classification**:
  $$\text{crowd\_percentage} = \frac{\text{estimated\_attendance}}{\text{venue\_capacity}} \times 100$$
  The percentage is mapped to configurable thresholds stored in `crowd_thresholds` (`LOW`, `MODERATE`, `HIGH`, `VERY HIGH`, `OVER CAPACITY`).
- **Supported Inference Modes** (`PredictionRequest.model_type` in `backend/app/schemas.py`):
  - `random_forest` (default)
  - `gradient_boosting`
  - `ensemble` (combines Random Forest and Gradient Boosting estimates)

---

## 2. Feature Engineering

As specified in `docs/ARCHITECTURE.md`, the pipeline consumes **10 input features**:

| Feature | Type | Source / Derivation |
|---|---|---|
| `city` | Categorical | City name (`city_name` from `historical_attendance` / `PredictionRequest`) |
| `venue_name` | Categorical | Venue name (`venue_name`) |
| `event_category` | Categorical | One of the 8 `EVENT_CATEGORIES` (`Festivals`, `Concerts`, etc.) |
| `venue_capacity` | Numeric | Physical capacity of the venue (`50` to `2,000,000`) |
| `day_of_week` | Numeric | Derived from `event_date` (`0` = Monday .. `6` = Sunday) |
| `month` | Numeric | Derived from `event_date` (`1` .. `12`) |
| `is_weekend` | Numeric (binary) | Derived from `day_of_week` (`1` if Saturday/Sunday else `0`) |
| `time_of_day` | Numeric | Event start hour (`0` .. `23`) |
| `event_duration_hours` | Numeric | Duration in hours (`0.5` .. `24.0`) |
| `historical_avg_attendance` | Numeric | Venue/category baseline attendance (or user-supplied `historical_attendance` in `PredictionRequest`, returned as `historical_baseline_used`) |

---

## 3. Preprocessing (`ColumnTransformer`)

A Scikit-learn `ColumnTransformer` prevents data leakage by fitting exclusively on the training fold and transforming validation/inference inputs identically:

1. **Categorical Features** (`city`, `venue_name`, `event_category`):
   - Encoded with `OneHotEncoder(handle_unknown="ignore")`.
   - Using `handle_unknown="ignore"` ensures that newly added user venues or cities outside the training vocabulary do not crash inference (`POST /api/predictions/predict`).
2. **Numeric Features** (`venue_capacity`, `day_of_week`, `month`, `is_weekend`, `time_of_day`, `event_duration_hours`, `historical_avg_attendance`):
   - Standardized with `StandardScaler()` (zero mean, unit variance).

---

## 4. Model Comparison: Random Forest vs. Gradient Boosting

Both models are trained on the same preprocessed feature matrix and persisted via `joblib` under `ML_ARTIFACTS_DIR` (defaults to `backend/ml_artifacts`):

| Dimension | `RandomForestRegressor` | `GradientBoostingRegressor` |
|---|---|---|
| **Learning Paradigm** | Bagging (parallel independent decision trees trained on bootstrap samples) | Boosting (sequential shallow trees minimizing residual error) |
| **Variance vs. Bias** | Strong variance reduction; robust against noisy outliers | Strong bias reduction; captures subtle non-linear interactions |
| **Native Uncertainty** | Direct per-tree variance across `estimators_` (`tree.predict(X)`) | Estimated from training/holdout residual quantiles |
| **Interpretability** | Gini/variance-reduction `feature_importances_` | Deviance-reduction `feature_importances_` |
| **Default Role** | Default selector (`model_type="random_forest"`) | Comparison benchmark & `ensemble` partner |

Both models are compared side by side in `PredictionResponse.model_comparison` (`Dict[str, ModelMetricsSummary]`), reporting each model's predicted attendance, percentage, and offline evaluation metrics.

---

## 5. Evaluation Methodology (MAE, RMSE, R², CV R²)

Each training run (`POST /api/ml/train` or startup initialization) performs an **80/20 train/test split** plus **cross-validation** and persists the results in the `ml_model_runs` table (`MLModelRun` in `backend/app/models.py`):

- **MAE (Mean Absolute Error)**:
  $$\text{MAE} = \frac{1}{n}\sum_{i=1}^{n} |y_i - \hat{y}_i|$$
  Measures average absolute attendance error in headcount (directly interpretable by event organizers).
- **RMSE (Root Mean Squared Error)**:
  $$\text{RMSE} = \sqrt{\frac{1}{n}\sum_{i=1}^{n} (y_i - \hat{y}_i)^2}$$
  Penalizes large under-/over-predictions more heavily than MAE, critical for avoiding unexpected over-capacity crushes.
- **R² Score (Coefficient of Determination)**:
  $$R^2 = 1 - \frac{\sum (y_i - \hat{y}_i)^2}{\sum (y_i - \bar{y})^2}$$
  Evaluated on the 20% holdout split (`r2_score` / `r2`).
- **Cross-Validation R² (`cv_r2_score` / `cv_r2`)**:
  Mean R² across K-fold cross-validation to detect overfitting to a single split.

> **Important Note on Metrics**: Exact MAE, RMSE, and R² values depend on the live records currently stored in `historical_attendance` (`real_historical` + `manual_observation` + `synthetic_demo`). Check `GET /api/ml/status` or `ml_model_runs` in your running instance for the metrics computed on the active dataset.

---

## 6. Uncertainty Interval Computation

Point estimates alone can mislead venue planners. The pipeline computes an explicit prediction interval `[uncertainty_low, uncertainty_high]` alongside `confidence_note`:

- **Random Forest**: Evaluates individual regression trees in the trained forest (`estimators_`) on the transformed input vector to obtain the empirical tree-prediction spread (10th–90th percentile / $\pm 1.28\sigma$).
- **Gradient Boosting**: Derives bounds using empirical residual quantiles from model evaluation.
- **Clamping**: Bounds are clamped to valid non-negative integers (`0 <= uncertainty_low <= estimated_attendance <= uncertainty_high`).

---

## 7. Hourly ML Inference (`00:00`–`23:00`)

When predicting an event (`POST /api/predictions/predict`) or inspecting event details (`GET /api/events/{id}`), the ML engine runs **24 hourly evaluations** (`time_of_day = 0, 1, ..., 23`) while holding the event's date, venue, category, duration, and baseline constant:

- Outputs `hourly_profile`: `List[HourlyPoint]` (`hour`, `label`, `estimated_attendance`, `crowd_percentage`, `crowd_level`).
- Identifies `peak_hours`: Highest-congestion hour windows.
- Identifies `less_crowded_recommendations`: Lower-utilization time windows to help stagger arrival or reschedule non-fixed events.

---

## 8. Honest Limitations When Real Telemetry Is Limited

1. **Synthetic Demo Circularity**: Because real municipal/ticketing attendance datasets across all 31 Karnataka districts are not openly available via free APIs, initial bootstrapping relies heavily on `synthetic_demo` rows. Models trained primarily on synthetic rules learn those synthetic patterns and can exhibit artificially optimistic R² scores on synthetic holdouts.
2. **Data-Sufficiency Guardrail**: Both `PredictionResponse.data_sufficiency` and `EventDetailOut.data_sufficiency` expose `DataSufficiencyInfo`:
   - `total_records`
   - `real_historical_count`
   - `manual_observation_count`
   - `synthetic_demo_count`
   - `is_limited_real_data` (`bool`)
   - `warning_message`
   When real and manual observations are scarce, the API and UI explicitly warn users that predictions are exploratory until verified field data is added.
3. **No Live External Signals**: By design (API-key-free architecture), the model has no access to real-time weather forecasts, traffic congestion APIs, ticket sales velocity, or social media hype. Unprecedented events (e.g., surprise celebrity appearances or severe rain) will deviate from predictions.
4. **Cold-Start Venues & Categories**: For brand-new venues added by users (`is_verified=False`) with zero prior `historical_attendance` rows, `OneHotEncoder(handle_unknown="ignore")` falls back to numeric capacity, timing, category, and `historical_avg_attendance` signals, resulting in wider uncertainty.
