"""Initial schema for Karnataka Crowd Predictor.

Revision ID: 001_initial_schema
Revises:
Create Date: 2026-12-09 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "001_initial_schema"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. states
    op.create_table(
        "states",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("code", sa.String(length=10), nullable=False),
        sa.Column("country", sa.String(length=80), nullable=False, server_default="India"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
        sa.UniqueConstraint("name"),
    )
    op.create_index(op.f("ix_states_id"), "states", ["id"], unique=False)
    op.create_index(op.f("ix_states_name"), "states", ["name"], unique=True)

    # 2. districts
    op.create_table(
        "districts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("state_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("region", sa.String(length=80), nullable=False, server_default="Karnataka"),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.ForeignKeyConstraint(["state_id"], ["states.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_districts_id"), "districts", ["id"], unique=False)
    op.create_index(op.f("ix_districts_name"), "districts", ["name"], unique=False)
    op.create_index(op.f("ix_districts_state_id"), "districts", ["state_id"], unique=False)

    # 3. cities
    op.create_table(
        "cities",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("district_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.ForeignKeyConstraint(["district_id"], ["districts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_cities_district_id"), "cities", ["district_id"], unique=False)
    op.create_index(op.f("ix_cities_id"), "cities", ["id"], unique=False)
    op.create_index(op.f("ix_cities_name"), "cities", ["name"], unique=False)

    # 4. venues
    op.create_table(
        "venues",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("city_id", sa.Integer(), nullable=False),
        sa.Column("district_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("address", sa.String(length=300), nullable=False, server_default=""),
        sa.Column("capacity", sa.Integer(), nullable=False),
        sa.Column("venue_type", sa.String(length=80), nullable=False, server_default="Public Ground"),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.text("1")),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["city_id"], ["cities.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["district_id"], ["districts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_venues_city_id"), "venues", ["city_id"], unique=False)
    op.create_index(op.f("ix_venues_district_id"), "venues", ["district_id"], unique=False)
    op.create_index(op.f("ix_venues_id"), "venues", ["id"], unique=False)
    op.create_index(op.f("ix_venues_name"), "venues", ["name"], unique=False)

    # 5. events
    op.create_table(
        "events",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=220), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("category", sa.String(length=80), nullable=False),
        sa.Column("venue_id", sa.Integer(), nullable=False),
        sa.Column("event_date", sa.Date(), nullable=False),
        sa.Column("start_hour", sa.Integer(), nullable=False, server_default="18"),
        sa.Column("duration_hours", sa.Float(), nullable=False, server_default="3.0"),
        sa.Column("predicted_attendance", sa.Integer(), nullable=True),
        sa.Column("actual_attendance", sa.Integer(), nullable=True),
        sa.Column("crowd_percentage", sa.Float(), nullable=True),
        sa.Column("crowd_level", sa.String(length=32), nullable=True),
        sa.Column("uncertainty_low", sa.Integer(), nullable=True),
        sa.Column("uncertainty_high", sa.Integer(), nullable=True),
        sa.Column("data_source", sa.String(length=40), nullable=False, server_default="synthetic_demo"),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["venue_id"], ["venues.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_events_category"), "events", ["category"], unique=False)
    op.create_index(op.f("ix_events_crowd_level"), "events", ["crowd_level"], unique=False)
    op.create_index(op.f("ix_events_event_date"), "events", ["event_date"], unique=False)
    op.create_index(op.f("ix_events_id"), "events", ["id"], unique=False)
    op.create_index(op.f("ix_events_title"), "events", ["title"], unique=False)
    op.create_index(op.f("ix_events_venue_id"), "events", ["venue_id"], unique=False)

    # 6. historical_attendance
    op.create_table(
        "historical_attendance",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("venue_id", sa.Integer(), nullable=True),
        sa.Column("city_name", sa.String(length=120), nullable=False),
        sa.Column("district_name", sa.String(length=120), nullable=False),
        sa.Column("venue_name", sa.String(length=200), nullable=False),
        sa.Column("event_category", sa.String(length=80), nullable=False),
        sa.Column("venue_capacity", sa.Integer(), nullable=False),
        sa.Column("event_date", sa.Date(), nullable=False),
        sa.Column("day_of_week", sa.Integer(), nullable=False),
        sa.Column("month", sa.Integer(), nullable=False),
        sa.Column("time_of_day", sa.Integer(), nullable=False),
        sa.Column("event_duration_hours", sa.Float(), nullable=False),
        sa.Column("actual_attendance", sa.Integer(), nullable=False),
        sa.Column("crowd_percentage", sa.Float(), nullable=False),
        sa.Column("data_source", sa.String(length=40), nullable=False, server_default="synthetic_demo"),
        sa.Column("notes", sa.String(length=300), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["venue_id"], ["venues.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_historical_attendance_city_name"), "historical_attendance", ["city_name"], unique=False)
    op.create_index(op.f("ix_historical_attendance_data_source"), "historical_attendance", ["data_source"], unique=False)
    op.create_index(op.f("ix_historical_attendance_district_name"), "historical_attendance", ["district_name"], unique=False)
    op.create_index(op.f("ix_historical_attendance_event_category"), "historical_attendance", ["event_category"], unique=False)
    op.create_index(op.f("ix_historical_attendance_event_date"), "historical_attendance", ["event_date"], unique=False)
    op.create_index(op.f("ix_historical_attendance_id"), "historical_attendance", ["id"], unique=False)
    op.create_index(op.f("ix_historical_attendance_venue_id"), "historical_attendance", ["venue_id"], unique=False)
    op.create_index(op.f("ix_historical_attendance_venue_name"), "historical_attendance", ["venue_name"], unique=False)

    # 7. prediction_logs
    op.create_table(
        "prediction_logs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("state_name", sa.String(length=100), nullable=False, server_default="Karnataka"),
        sa.Column("district_name", sa.String(length=120), nullable=False),
        sa.Column("city_name", sa.String(length=120), nullable=False),
        sa.Column("venue_name", sa.String(length=200), nullable=False),
        sa.Column("event_title", sa.String(length=220), nullable=True),
        sa.Column("event_category", sa.String(length=80), nullable=False),
        sa.Column("venue_capacity", sa.Integer(), nullable=False),
        sa.Column("event_date", sa.Date(), nullable=False),
        sa.Column("time_of_day", sa.Integer(), nullable=False),
        sa.Column("event_duration_hours", sa.Float(), nullable=False),
        sa.Column("historical_avg_attendance", sa.Integer(), nullable=False),
        sa.Column("model_used", sa.String(length=40), nullable=False),
        sa.Column("estimated_attendance", sa.Integer(), nullable=False),
        sa.Column("crowd_percentage", sa.Float(), nullable=False),
        sa.Column("crowd_level", sa.String(length=32), nullable=False),
        sa.Column("uncertainty_low", sa.Integer(), nullable=False),
        sa.Column("uncertainty_high", sa.Integer(), nullable=False),
        sa.Column("peak_hours_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("less_crowded_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_prediction_logs_id"), "prediction_logs", ["id"], unique=False)

    # 8. crowd_thresholds
    op.create_table(
        "crowd_thresholds",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("level_name", sa.String(length=32), nullable=False),
        sa.Column("min_pct", sa.Float(), nullable=False),
        sa.Column("max_pct", sa.Float(), nullable=True),
        sa.Column("color_hex", sa.String(length=20), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="1"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("level_name"),
    )
    op.create_index(op.f("ix_crowd_thresholds_id"), "crowd_thresholds", ["id"], unique=False)

    # 9. ml_model_runs
    op.create_table(
        "ml_model_runs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("model_name", sa.String(length=60), nullable=False),
        sa.Column("mae", sa.Float(), nullable=False),
        sa.Column("rmse", sa.Float(), nullable=False),
        sa.Column("r2_score", sa.Float(), nullable=False),
        sa.Column("cv_r2_score", sa.Float(), nullable=False),
        sa.Column("training_samples", sa.Integer(), nullable=False),
        sa.Column("real_samples", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("manual_samples", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("synthetic_samples", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("feature_importances_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("trained_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_ml_model_runs_id"), "ml_model_runs", ["id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_ml_model_runs_id"), table_name="ml_model_runs")
    op.drop_table("ml_model_runs")

    op.drop_index(op.f("ix_crowd_thresholds_id"), table_name="crowd_thresholds")
    op.drop_table("crowd_thresholds")

    op.drop_index(op.f("ix_prediction_logs_id"), table_name="prediction_logs")
    op.drop_table("prediction_logs")

    op.drop_index(op.f("ix_historical_attendance_venue_name"), table_name="historical_attendance")
    op.drop_index(op.f("ix_historical_attendance_venue_id"), table_name="historical_attendance")
    op.drop_index(op.f("ix_historical_attendance_id"), table_name="historical_attendance")
    op.drop_index(op.f("ix_historical_attendance_event_date"), table_name="historical_attendance")
    op.drop_index(op.f("ix_historical_attendance_event_category"), table_name="historical_attendance")
    op.drop_index(op.f("ix_historical_attendance_district_name"), table_name="historical_attendance")
    op.drop_index(op.f("ix_historical_attendance_data_source"), table_name="historical_attendance")
    op.drop_index(op.f("ix_historical_attendance_city_name"), table_name="historical_attendance")
    op.drop_table("historical_attendance")

    op.drop_index(op.f("ix_events_venue_id"), table_name="events")
    op.drop_index(op.f("ix_events_title"), table_name="events")
    op.drop_index(op.f("ix_events_id"), table_name="events")
    op.drop_index(op.f("ix_events_event_date"), table_name="events")
    op.drop_index(op.f("ix_events_crowd_level"), table_name="events")
    op.drop_index(op.f("ix_events_category"), table_name="events")
    op.drop_table("events")

    op.drop_index(op.f("ix_venues_name"), table_name="venues")
    op.drop_index(op.f("ix_venues_id"), table_name="venues")
    op.drop_index(op.f("ix_venues_district_id"), table_name="venues")
    op.drop_index(op.f("ix_venues_city_id"), table_name="venues")
    op.drop_table("venues")

    op.drop_index(op.f("ix_cities_name"), table_name="cities")
    op.drop_index(op.f("ix_cities_id"), table_name="cities")
    op.drop_index(op.f("ix_cities_district_id"), table_name="cities")
    op.drop_table("cities")

    op.drop_index(op.f("ix_districts_state_id"), table_name="districts")
    op.drop_index(op.f("ix_districts_name"), table_name="districts")
    op.drop_index(op.f("ix_districts_id"), table_name="districts")
    op.drop_table("districts")

    op.drop_index(op.f("ix_states_name"), table_name="states")
    op.drop_index(op.f("ix_states_id"), table_name="states")
    op.drop_table("states")
