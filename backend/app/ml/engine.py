from __future__ import annotations

import json
import math
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import City, CrowdThreshold, HistoricalAttendance, MLModelRun, Venue

CATEGORICAL_FEATURES = ["city_name", "venue_name", "event_category"]
NUMERIC_FEATURES = [
    "venue_capacity",
    "day_of_week",
    "month",
    "is_weekend",
    "time_of_day",
    "event_duration_hours",
    "historical_avg_attendance",
]
ALL_FEATURES = CATEGORICAL_FEATURES + NUMERIC_FEATURES

DEFAULT_THRESHOLDS = [
    {"level_name": "LOW", "min_pct": 0.0, "max_pct": 25.0, "color_hex": "#10b981", "sort_order": 1},
    {"level_name": "MODERATE", "min_pct": 25.01, "max_pct": 50.0, "color_hex": "#38bdf8", "sort_order": 2},
    {"level_name": "HIGH", "min_pct": 50.01, "max_pct": 75.0, "color_hex": "#f59e0b", "sort_order": 3},
    {"level_name": "VERY HIGH", "min_pct": 75.01, "max_pct": 100.0, "color_hex": "#f97316", "sort_order": 4},
    {"level_name": "OVER CAPACITY", "min_pct": 100.01, "max_pct": None, "color_hex": "#ef4444", "sort_order": 5},
]


class CrowdMLEngine:
    """Scikit-learn ML engine for Karnataka event crowd prediction."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self.artifacts_dir = Path(self.settings.ml_artifacts_dir)

        self.rf_pipeline: Pipeline | None = None
        self.gb_pipeline: Pipeline | None = None
        self.metadata: dict[str, Any] | None = None

    @property
    def rf_path(self) -> Path:
        return self.artifacts_dir / "rf_pipeline.joblib"

    @property
    def gb_path(self) -> Path:
        return self.artifacts_dir / "gb_pipeline.joblib"

    @property
    def meta_path(self) -> Path:
        return self.artifacts_dir / "model_metadata.json"

    @staticmethod
    def _threshold_field(item: dict | Any, field: str, default: Any = None) -> Any:
        if isinstance(item, dict):
            return item.get(field, default)
        return getattr(item, field, default)

    def classify_crowd(self, crowd_pct: float, thresholds: list[dict]) -> str:
        """Classify a crowd percentage using sorted threshold bands."""
        active = thresholds if thresholds else DEFAULT_THRESHOLDS
        ordered = sorted(
            active,
            key=lambda t: (
                self._threshold_field(t, "sort_order", 999),
                self._threshold_field(t, "min_pct", 0.0),
            ),
        )
        for item in ordered:
            max_pct = self._threshold_field(item, "max_pct")
            level_name = str(self._threshold_field(item, "level_name", "LOW"))
            if max_pct is None or crowd_pct <= float(max_pct):
                return level_name
        return str(self._threshold_field(ordered[-1], "level_name", "OVER CAPACITY"))

    def get_data_sufficiency(self, db: Session) -> dict:
        """Count HistoricalAttendance rows by provenance and report honest sufficiency diagnostics."""
        rows = (
            db.query(HistoricalAttendance.data_source, func.count(HistoricalAttendance.id))
            .group_by(HistoricalAttendance.data_source)
            .all()
        )
        counts = {"real_historical": 0, "manual_observation": 0, "synthetic_demo": 0}
        other_count = 0
        for source, cnt in rows:
            if source in counts:
                counts[source] = int(cnt)
            else:
                other_count += int(cnt)

        real_cnt = counts["real_historical"]
        manual_cnt = counts["manual_observation"]
        synth_cnt = counts["synthetic_demo"]
        total = real_cnt + manual_cnt + synth_cnt + other_count
        verified_cnt = real_cnt + manual_cnt
        is_limited = verified_cnt < 100

        if total == 0:
            warning = (
                "No historical attendance records found in the database. "
                "Seed the database or add real observations before training."
            )
        elif is_limited:
            synth_pct = round((synth_cnt / total) * 100.0, 1) if total else 0.0
            warning = (
                f"Limited real-world training data: {verified_cnt} verified records "
                f"({real_cnt} real_historical, {manual_cnt} manual_observation) vs "
                f"{synth_cnt} synthetic_demo records ({synth_pct}% of dataset). "
                "Predictions reflect learned Karnataka domain patterns and calibration benchmarks, "
                "and accuracy will improve as more field observations are recorded."
            )
        else:
            warning = (
                f"Sufficient real-world coverage: {verified_cnt} verified records "
                f"({real_cnt} real_historical, {manual_cnt} manual_observation) alongside "
                f"{synth_cnt} synthetic_demo records."
            )

        return {
            "total_records": total,
            "real_historical_count": real_cnt,
            "manual_observation_count": manual_cnt,
            "synthetic_demo_count": synth_cnt,
            "is_limited_real_data": is_limited,
            "warning_message": warning,
        }

    @staticmethod
    def _build_preprocessor() -> ColumnTransformer:
        return ColumnTransformer(
            transformers=[
                ("cat", OneHotEncoder(handle_unknown="ignore"), CATEGORICAL_FEATURES),
                ("num", StandardScaler(), NUMERIC_FEATURES),
            ]
        )

    def _build_rf_pipeline(self) -> Pipeline:
        return Pipeline(
            steps=[
                ("preprocessor", self._build_preprocessor()),
                (
                    "regressor",
                    RandomForestRegressor(
                        n_estimators=150,
                        max_depth=16,
                        min_samples_leaf=2,
                        random_state=42,
                        n_jobs=-1,
                    ),
                ),
            ]
        )

    def _build_gb_pipeline(self) -> Pipeline:
        return Pipeline(
            steps=[
                ("preprocessor", self._build_preprocessor()),
                (
                    "regressor",
                    GradientBoostingRegressor(
                        n_estimators=150,
                        learning_rate=0.08,
                        max_depth=5,
                        random_state=42,
                    ),
                ),
            ]
        )

    @staticmethod
    def _compute_fold_baselines(
        train_df: pd.DataFrame,
        eval_df: pd.DataFrame | None = None,
    ) -> tuple[pd.Series, pd.Series | None, dict[str, Any]]:
        """Compute leak-free historical_avg_attendance using LOO on train_df and lookup on eval_df."""
        vc_stats = (
            train_df.groupby(["venue_name", "event_category"])["actual_attendance"]
            .agg(["sum", "count", "mean"])
            .to_dict("index")
        )
        v_stats = (
            train_df.groupby("venue_name")["actual_attendance"]
            .agg(["sum", "count", "mean"])
            .to_dict("index")
        )
        ratios = train_df["actual_attendance"] / train_df["venue_capacity"].clip(lower=1)
        ratio_df = pd.DataFrame(
            {
                "event_category": train_df["event_category"].values,
                "ratio": ratios.values,
            }
        )
        c_stats = ratio_df.groupby("event_category")["ratio"].agg(["sum", "count", "mean"]).to_dict("index")
        global_ratio = float(ratios.mean()) if len(ratios) > 0 else 0.55

        train_vals = []
        for idx, row in train_df.iterrows():
            vc_key = (row["venue_name"], row["event_category"])
            v_key = row["venue_name"]
            c_key = row["event_category"]
            y_val = float(row["actual_attendance"])
            cap = float(row["venue_capacity"])
            r_val = y_val / max(cap, 1.0)

            vc = vc_stats.get(vc_key)
            v = v_stats.get(v_key)
            c = c_stats.get(c_key)

            if vc and vc["count"] > 1:
                baseline = (vc["sum"] - y_val) / (vc["count"] - 1)
            elif v and v["count"] > 1:
                baseline = (v["sum"] - y_val) / (v["count"] - 1)
            elif c and c["count"] > 1:
                loo_ratio = (c["sum"] - r_val) / (c["count"] - 1)
                baseline = loo_ratio * cap
            else:
                baseline = global_ratio * cap
            train_vals.append(int(round(max(0.0, baseline))))

        train_series = pd.Series(train_vals, index=train_df.index, dtype=float)

        eval_series: pd.Series | None = None
        if eval_df is not None:
            eval_vals = []
            for _, row in eval_df.iterrows():
                vc_key = (row["venue_name"], row["event_category"])
                v_key = row["venue_name"]
                c_key = row["event_category"]
                cap = float(row["venue_capacity"])

                if vc_key in vc_stats:
                    baseline = vc_stats[vc_key]["mean"]
                elif v_key in v_stats:
                    baseline = v_stats[v_key]["mean"]
                elif c_key in c_stats:
                    baseline = c_stats[c_key]["mean"] * cap
                else:
                    baseline = global_ratio * cap
                eval_vals.append(int(round(max(0.0, baseline))))
            eval_series = pd.Series(eval_vals, index=eval_df.index, dtype=float)

        lookup_meta = {
            "venue_category_baselines": {
                f"{k[0]}|||{k[1]}": round(float(v["mean"]), 2) for k, v in vc_stats.items()
            },
            "venue_baselines": {k: round(float(v["mean"]), 2) for k, v in v_stats.items()},
            "category_ratios": {k: round(float(v["mean"]), 4) for k, v in c_stats.items()},
            "global_ratio": round(float(global_ratio), 4),
        }
        return train_series, eval_series, lookup_meta

    @staticmethod
    def _aggregate_feature_importances(rf_pipe: Pipeline, gb_pipe: Pipeline) -> list[dict]:
        """Group one-hot and numeric feature importances back to the 10 readable feature names."""
        def _single_model_grouped(pipe: Pipeline) -> dict[str, float]:
            preprocessor: ColumnTransformer = pipe.named_steps["preprocessor"]
            regressor = pipe.named_steps["regressor"]
            raw_imp = np.asarray(regressor.feature_importances_, dtype=float)

            ohe: OneHotEncoder = preprocessor.named_transformers_["cat"]
            grouped: dict[str, float] = {}
            offset = 0
            for cat_name, categories in zip(CATEGORICAL_FEATURES, ohe.categories_):
                n_cols = len(categories)
                grouped[cat_name] = float(raw_imp[offset : offset + n_cols].sum())
                offset += n_cols

            for num_name in NUMERIC_FEATURES:
                grouped[num_name] = float(raw_imp[offset]) if offset < len(raw_imp) else 0.0
                offset += 1
            return grouped

        rf_grouped = _single_model_grouped(rf_pipe)
        gb_grouped = _single_model_grouped(gb_pipe)

        combined = {
            feat: 0.5 * (rf_grouped.get(feat, 0.0) + gb_grouped.get(feat, 0.0))
            for feat in ALL_FEATURES
        }
        total = sum(combined.values()) or 1.0
        normalized = [
            {"feature": feat, "importance": round(val / total, 4)}
            for feat, val in combined.items()
        ]
        normalized.sort(key=lambda x: x["importance"], reverse=True)
        return normalized

    def _load_historical_dataframe(self, db: Session) -> pd.DataFrame:
        records = db.query(HistoricalAttendance).all()
        if len(records) < 10:
            raise ValueError(
                f"At least 10 HistoricalAttendance records are required to train models (found {len(records)})."
            )
        rows = []
        for rec in records:
            rows.append(
                {
                    "city_name": rec.city_name,
                    "venue_name": rec.venue_name,
                    "event_category": rec.event_category,
                    "venue_capacity": int(rec.venue_capacity),
                    "day_of_week": int(rec.day_of_week),
                    "month": int(rec.month),
                    "is_weekend": 1 if int(rec.day_of_week) in (5, 6) else 0,
                    "time_of_day": int(rec.time_of_day),
                    "event_duration_hours": float(rec.event_duration_hours),
                    "actual_attendance": int(rec.actual_attendance),
                    "data_source": rec.data_source,
                }
            )
        return pd.DataFrame(rows)

    def train_and_evaluate(self, db: Session) -> dict:
        """Train RandomForest & GradientBoosting pipelines, evaluate, persist artifacts, and log runs."""
        df = self._load_historical_dataframe(db)
        data_sufficiency = self.get_data_sufficiency(db)

        # 80/20 evaluation split with leak-free baselines computed strictly from train_df
        train_df, test_df = train_test_split(df, test_size=0.2, random_state=42)
        train_df = train_df.copy()
        test_df = test_df.copy()

        train_hist, test_hist, _ = self._compute_fold_baselines(train_df, test_df)
        train_df["historical_avg_attendance"] = train_hist
        test_df["historical_avg_attendance"] = test_hist

        X_train = train_df[ALL_FEATURES]
        y_train = train_df["actual_attendance"].values
        X_test = test_df[ALL_FEATURES]
        y_test = test_df["actual_attendance"].values

        rf_eval = self._build_rf_pipeline()
        gb_eval = self._build_gb_pipeline()
        rf_eval.fit(X_train, y_train)
        gb_eval.fit(X_train, y_train)

        rf_preds = np.clip(rf_eval.predict(X_test), 0, None)
        gb_preds = np.clip(gb_eval.predict(X_test), 0, None)

        rf_mae = round(float(mean_absolute_error(y_test, rf_preds)), 2)
        rf_rmse = round(float(math.sqrt(mean_squared_error(y_test, rf_preds))), 2)
        rf_r2 = round(float(r2_score(y_test, rf_preds)), 4)

        gb_mae = round(float(mean_absolute_error(y_test, gb_preds)), 2)
        gb_rmse = round(float(math.sqrt(mean_squared_error(y_test, gb_preds))), 2)
        gb_r2 = round(float(r2_score(y_test, gb_preds)), 4)

        # Residual quantiles/std on out-of-sample test set for GB uncertainty
        gb_residuals = y_test - gb_preds
        gb_residual_std = float(np.std(gb_residuals)) if len(gb_residuals) > 1 else max(50.0, gb_rmse)
        gb_q10 = float(np.percentile(gb_residuals, 10))
        gb_q90 = float(np.percentile(gb_residuals, 90))

        # 5-fold cross-validation with per-fold leak-free baseline computation
        kf = KFold(n_splits=5, shuffle=True, random_state=42)
        rf_cv_scores: list[float] = []
        gb_cv_scores: list[float] = []

        for tr_idx, val_idx in kf.split(df):
            fold_tr = df.iloc[tr_idx].copy()
            fold_val = df.iloc[val_idx].copy()
            tr_base, val_base, _ = self._compute_fold_baselines(fold_tr, fold_val)
            fold_tr["historical_avg_attendance"] = tr_base
            fold_val["historical_avg_attendance"] = val_base

            X_f_tr = fold_tr[ALL_FEATURES]
            y_f_tr = fold_tr["actual_attendance"].values
            X_f_val = fold_val[ALL_FEATURES]
            y_f_val = fold_val["actual_attendance"].values

            rf_f = self._build_rf_pipeline()
            gb_f = self._build_gb_pipeline()
            rf_f.fit(X_f_tr, y_f_tr)
            gb_f.fit(X_f_tr, y_f_tr)

            rf_cv_scores.append(float(r2_score(y_f_val, np.clip(rf_f.predict(X_f_val), 0, None))))
            gb_cv_scores.append(float(r2_score(y_f_val, np.clip(gb_f.predict(X_f_val), 0, None))))

        rf_cv_r2 = round(float(np.mean(rf_cv_scores)), 4)
        gb_cv_r2 = round(float(np.mean(gb_cv_scores)), 4)

        # Fit final production pipelines on full dataset using leak-free LOO baselines
        full_df = df.copy()
        full_hist, _, full_lookup_meta = self._compute_fold_baselines(full_df, None)
        full_df["historical_avg_attendance"] = full_hist

        X_full = full_df[ALL_FEATURES]
        y_full = full_df["actual_attendance"].values

        rf_final = self._build_rf_pipeline()
        gb_final = self._build_gb_pipeline()
        rf_final.fit(X_full, y_full)
        gb_final.fit(X_full, y_full)

        feature_importances = self._aggregate_feature_importances(rf_final, gb_final)
        best_model = (
            "random_forest"
            if (rf_r2, rf_cv_r2) >= (gb_r2, gb_cv_r2)
            else "gradient_boosting"
        )
        trained_at_dt = datetime.now(timezone.utc).replace(tzinfo=None)
        trained_at_iso = trained_at_dt.isoformat() + "Z"

        self.artifacts_dir.mkdir(parents=True, exist_ok=True)
        joblib.dump(rf_final, self.rf_path)
        joblib.dump(gb_final, self.gb_path)

        metadata = {
            "random_forest": {
                "mae": rf_mae,
                "rmse": rf_rmse,
                "r2": rf_r2,
                "cv_r2": rf_cv_r2,
            },
            "gradient_boosting": {
                "mae": gb_mae,
                "rmse": gb_rmse,
                "r2": gb_r2,
                "cv_r2": gb_cv_r2,
            },
            "best_model": best_model,
            "feature_importances": feature_importances,
            "gb_residual_std": round(gb_residual_std, 2),
            "gb_residual_q10": round(gb_q10, 2),
            "gb_residual_q90": round(gb_q90, 2),
            "trained_at": trained_at_iso,
            "training_samples": len(df),
            **full_lookup_meta,
        }
        with self.meta_path.open("w", encoding="utf-8") as fh:
            json.dump(metadata, fh, indent=2)

        self.rf_pipeline = rf_final
        self.gb_pipeline = gb_final
        self.metadata = metadata

        # Record both model runs in database
        importances_json = json.dumps(feature_importances)
        rf_run = MLModelRun(
            model_name="RandomForestRegressor",
            mae=rf_mae,
            rmse=rf_rmse,
            r2_score=rf_r2,
            cv_r2_score=rf_cv_r2,
            training_samples=len(df),
            real_samples=data_sufficiency["real_historical_count"],
            manual_samples=data_sufficiency["manual_observation_count"],
            synthetic_samples=data_sufficiency["synthetic_demo_count"],
            feature_importances_json=importances_json,
            trained_at=trained_at_dt,
        )
        gb_run = MLModelRun(
            model_name="GradientBoostingRegressor",
            mae=gb_mae,
            rmse=gb_rmse,
            r2_score=gb_r2,
            cv_r2_score=gb_cv_r2,
            training_samples=len(df),
            real_samples=data_sufficiency["real_historical_count"],
            manual_samples=data_sufficiency["manual_observation_count"],
            synthetic_samples=data_sufficiency["synthetic_demo_count"],
            feature_importances_json=importances_json,
            trained_at=trained_at_dt,
        )
        db.add(rf_run)
        db.add(gb_run)
        db.commit()

        return self.get_status(db)

    def _load_from_disk(self) -> bool:
        if self.rf_path.exists() and self.gb_path.exists() and self.meta_path.exists():
            self.rf_pipeline = joblib.load(self.rf_path)
            self.gb_pipeline = joblib.load(self.gb_path)
            with self.meta_path.open("r", encoding="utf-8") as fh:
                self.metadata = json.load(fh)
            return True
        return False

    def load_or_train(self, db: Session) -> dict:
        """Load persisted pipelines and metadata if available; otherwise train and save them."""
        if self.rf_pipeline is not None and self.gb_pipeline is not None and self.metadata is not None:
            return self.get_status(db)
        if self._load_from_disk():
            return self.get_status(db)
        return self.train_and_evaluate(db)

    def get_status(self, db: Session) -> dict:
        """Return model comparison metrics, feature importances, timestamp, and data sufficiency."""
        if self.rf_pipeline is None or self.gb_pipeline is None or self.metadata is None:
            if not self._load_from_disk():
                return self.train_and_evaluate(db)

        assert self.metadata is not None
        return {
            "random_forest": self.metadata["random_forest"],
            "gradient_boosting": self.metadata["gradient_boosting"],
            "best_model": self.metadata["best_model"],
            "feature_importances": self.metadata["feature_importances"],
            "trained_at": self.metadata["trained_at"],
            "training_samples": self.metadata.get("training_samples", 0),
            "data_sufficiency": self.get_data_sufficiency(db),
        }

    def _resolve_historical_baseline(
        self,
        payload: dict,
        venue_name: str,
        event_category: str,
        venue_capacity: int,
        db: Session | None,
    ) -> int:
        if payload.get("historical_attendance") is not None:
            return max(0, int(payload["historical_attendance"]))

        if db is not None:
            vc_avg = (
                db.query(func.avg(HistoricalAttendance.actual_attendance))
                .filter(
                    HistoricalAttendance.venue_name == venue_name,
                    HistoricalAttendance.event_category == event_category,
                )
                .scalar()
            )
            if vc_avg is not None:
                return max(0, int(round(float(vc_avg))))

            v_avg = (
                db.query(func.avg(HistoricalAttendance.actual_attendance))
                .filter(HistoricalAttendance.venue_name == venue_name)
                .scalar()
            )
            if v_avg is not None:
                return max(0, int(round(float(v_avg))))

            cat_rows = (
                db.query(
                    HistoricalAttendance.actual_attendance,
                    HistoricalAttendance.venue_capacity,
                )
                .filter(HistoricalAttendance.event_category == event_category)
                .all()
            )
            if cat_rows:
                avg_ratio = sum(a / max(c, 1) for a, c in cat_rows) / len(cat_rows)
                return max(0, int(round(avg_ratio * venue_capacity)))

        if self.metadata:
            vc_map = self.metadata.get("venue_category_baselines", {})
            v_map = self.metadata.get("venue_baselines", {})
            c_map = self.metadata.get("category_ratios", {})
            vc_key = f"{venue_name}|||{event_category}"
            if vc_key in vc_map:
                return max(0, int(round(float(vc_map[vc_key]))))
            if venue_name in v_map:
                return max(0, int(round(float(v_map[venue_name]))))
            if event_category in c_map:
                return max(0, int(round(float(c_map[event_category]) * venue_capacity)))

        return max(0, int(round(0.55 * venue_capacity)))

    @staticmethod
    def _parse_event_date(raw_date: Any) -> date:
        if isinstance(raw_date, datetime):
            return raw_date.date()
        if isinstance(raw_date, date):
            return raw_date
        if isinstance(raw_date, str):
            return date.fromisoformat(raw_date[:10])
        return date.today()

    def _rf_uncertainty(self, X_row: pd.DataFrame, est: int) -> tuple[int, int]:
        assert self.rf_pipeline is not None
        preprocessor: ColumnTransformer = self.rf_pipeline.named_steps["preprocessor"]
        rf_model: RandomForestRegressor = self.rf_pipeline.named_steps["regressor"]
        X_trans = preprocessor.transform(X_row)
        tree_preds = np.array([float(tree.predict(X_trans)[0]) for tree in rf_model.estimators_])
        p10, p90 = np.percentile(tree_preds, [10, 90])
        low = max(0, int(round(min(float(p10), float(est)))))
        high = max(est, int(round(max(float(p90), float(est)))))
        return low, high

    def _gb_uncertainty(self, est: int) -> tuple[int, int]:
        assert self.metadata is not None
        residual_std = float(self.metadata.get("gb_residual_std", max(50.0, est * 0.12)))
        margin = 1.28 * residual_std
        low = max(0, int(round(est - margin)))
        high = max(est, int(round(est + margin)))
        return low, high

    def predict(
        self,
        payload: dict,
        thresholds: list[dict],
        db: Session | None = None,
    ) -> dict:
        """Predict event attendance, uncertainty bounds, and 24-hour crowd profile using trained pipelines."""
        if self.rf_pipeline is None or self.gb_pipeline is None or self.metadata is None:
            if db is not None:
                self.load_or_train(db)
            elif not self._load_from_disk():
                raise RuntimeError("ML pipelines are not loaded and no database session was provided to train.")

        assert self.rf_pipeline is not None
        assert self.gb_pipeline is not None
        assert self.metadata is not None

        venue_name = payload.get("venue_name")
        city_name = payload.get("city_name")
        if db is not None and (not venue_name or not city_name):
            if payload.get("venue_id"):
                venue_obj = db.query(Venue).filter(Venue.id == int(payload["venue_id"])).first()
                if venue_obj:
                    venue_name = venue_name or venue_obj.name
                    if venue_obj.city:
                        city_name = city_name or venue_obj.city.name
            if not city_name and payload.get("city_id"):
                city_obj = db.query(City).filter(City.id == int(payload["city_id"])).first()
                if city_obj:
                    city_name = city_obj.name

        city_name = city_name or "Bengaluru"
        venue_name = venue_name or "Custom Venue"
        event_category = payload["event_category"]
        venue_capacity = max(1, int(payload["venue_capacity"]))
        event_dt = self._parse_event_date(payload["event_date"])
        day_of_week = event_dt.weekday()
        month = event_dt.month
        is_weekend = 1 if day_of_week in (5, 6) else 0
        time_of_day = int(payload["time_of_day"])
        duration = float(payload["event_duration_hours"])

        historical_baseline_used = self._resolve_historical_baseline(
            payload=payload,
            venue_name=venue_name,
            event_category=event_category,
            venue_capacity=venue_capacity,
            db=db,
        )

        row_dict = {
            "city_name": city_name,
            "venue_name": venue_name,
            "event_category": event_category,
            "venue_capacity": venue_capacity,
            "day_of_week": day_of_week,
            "month": month,
            "is_weekend": is_weekend,
            "time_of_day": time_of_day,
            "event_duration_hours": duration,
            "historical_avg_attendance": float(historical_baseline_used),
        }
        X_row = pd.DataFrame([row_dict])[ALL_FEATURES]

        rf_pred = max(0, int(round(float(self.rf_pipeline.predict(X_row)[0]))))
        gb_pred = max(0, int(round(float(self.gb_pipeline.predict(X_row)[0]))))

        model_type = payload.get("model_type", "random_forest")
        if model_type == "gradient_boosting":
            estimated_attendance = gb_pred
            uncertainty_low, uncertainty_high = self._gb_uncertainty(estimated_attendance)
        elif model_type == "ensemble":
            estimated_attendance = int(round((rf_pred + gb_pred) / 2.0))
            rf_low, rf_high = self._rf_uncertainty(X_row, rf_pred)
            gb_low, gb_high = self._gb_uncertainty(gb_pred)
            uncertainty_low = max(0, min(estimated_attendance, int(round((rf_low + gb_low) / 2.0))))
            uncertainty_high = max(estimated_attendance, int(round((rf_high + gb_high) / 2.0)))
        else:
            model_type = "random_forest"
            estimated_attendance = rf_pred
            uncertainty_low, uncertainty_high = self._rf_uncertainty(X_row, estimated_attendance)

        crowd_percentage = round((estimated_attendance / venue_capacity) * 100.0, 2)
        crowd_level = self.classify_crowd(crowd_percentage, thresholds)

        # Build 24-hour ML-predicted profile
        hourly_rows = [{**row_dict, "time_of_day": h} for h in range(24)]
        X_hours = pd.DataFrame(hourly_rows)[ALL_FEATURES]
        if model_type == "gradient_boosting":
            hour_preds = np.clip(self.gb_pipeline.predict(X_hours), 0, None)
        elif model_type == "ensemble":
            rf_h = np.clip(self.rf_pipeline.predict(X_hours), 0, None)
            gb_h = np.clip(self.gb_pipeline.predict(X_hours), 0, None)
            hour_preds = 0.5 * (rf_h + gb_h)
        else:
            hour_preds = np.clip(self.rf_pipeline.predict(X_hours), 0, None)

        hourly_profile = []
        for h in range(24):
            h_est = max(0, int(round(float(hour_preds[h]))))
            h_pct = round((h_est / venue_capacity) * 100.0, 2)
            hourly_profile.append(
                {
                    "hour": h,
                    "label": f"{h:02d}:00",
                    "estimated_attendance": h_est,
                    "crowd_percentage": h_pct,
                    "crowd_level": self.classify_crowd(h_pct, thresholds),
                }
            )

        peak_sorted = sorted(
            hourly_profile,
            key=lambda p: (-p["estimated_attendance"], p["hour"]),
        )
        peak_hours = [p["label"] for p in peak_sorted[:3]]

        viable_hours = [p for p in hourly_profile if 7 <= p["hour"] <= 21]
        quiet_sorted = sorted(
            viable_hours,
            key=lambda p: (p["estimated_attendance"], p["hour"]),
        )
        less_crowded_recommendations = [p["label"] for p in quiet_sorted[:3]]

        if db is not None:
            data_sufficiency = self.get_data_sufficiency(db)
        else:
            data_sufficiency = {
                "total_records": int(self.metadata.get("training_samples", 0)),
                "real_historical_count": 0,
                "manual_observation_count": 0,
                "synthetic_demo_count": int(self.metadata.get("training_samples", 0)),
                "is_limited_real_data": True,
                "warning_message": (
                    "Prediction computed offline without database provenance query; "
                    "verify data sufficiency via /api/ml/status."
                ),
            }

        interval_method = (
            "Random Forest 10th–90th tree-ensemble percentiles"
            if model_type == "random_forest"
            else "Gradient Boosting ±1.28σ test residual interval"
            if model_type == "gradient_boosting"
            else "Blended RF tree-percentile and GB residual interval"
        )
        confidence_note = (
            f"80% prediction interval ({uncertainty_low:,}–{uncertainty_high:,} attendees) derived via "
            f"{interval_method}. "
            + (
                "Note: model training relies significantly on synthetic_demo data alongside real benchmarks."
                if data_sufficiency["is_limited_real_data"]
                else "Model trained on verified historical & field observation records."
            )
        )

        rf_metrics = self.metadata["random_forest"]
        gb_metrics = self.metadata["gradient_boosting"]
        model_comparison = {
            "random_forest": {
                "estimated_attendance": rf_pred,
                "crowd_percentage": round((rf_pred / venue_capacity) * 100.0, 2),
                "mae": rf_metrics["mae"],
                "rmse": rf_metrics["rmse"],
                "r2": rf_metrics["r2"],
                "cv_r2": rf_metrics["cv_r2"],
            },
            "gradient_boosting": {
                "estimated_attendance": gb_pred,
                "crowd_percentage": round((gb_pred / venue_capacity) * 100.0, 2),
                "mae": gb_metrics["mae"],
                "rmse": gb_metrics["rmse"],
                "r2": gb_metrics["r2"],
                "cv_r2": gb_metrics["cv_r2"],
            },
        }

        return {
            "model_used": model_type,
            "estimated_attendance": estimated_attendance,
            "venue_capacity": venue_capacity,
            "crowd_percentage": crowd_percentage,
            "crowd_level": crowd_level,
            "uncertainty_low": uncertainty_low,
            "uncertainty_high": uncertainty_high,
            "confidence_note": confidence_note,
            "peak_hours": peak_hours,
            "less_crowded_recommendations": less_crowded_recommendations,
            "hourly_profile": hourly_profile,
            "model_comparison": model_comparison,
            "feature_contributions": self.metadata["feature_importances"],
            "data_sufficiency": data_sufficiency,
            "historical_baseline_used": historical_baseline_used,
        }


ml_engine = CrowdMLEngine()
