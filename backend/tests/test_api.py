import csv
import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app.database as db_module
import app.main as main_module
from app.database import Base, get_db
from app.ml.engine import ml_engine


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    """Create an isolated temporary SQLite database and TestClient for API integration tests."""
    tmp_dir: Path = tmp_path_factory.mktemp("karnataka_test")
    test_db_path = tmp_dir / "test_karnataka.db"
    test_engine = create_engine(
        f"sqlite:///{test_db_path}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    orig_db_engine = db_module.engine
    orig_db_session = db_module.SessionLocal
    orig_main_engine = main_module.engine
    orig_main_session = main_module.SessionLocal
    orig_artifacts_dir = getattr(ml_engine, "artifacts_dir", None)

    db_module.engine = test_engine
    db_module.SessionLocal = TestingSessionLocal
    main_module.engine = test_engine
    main_module.SessionLocal = TestingSessionLocal
    if orig_artifacts_dir is not None:
        ml_engine.artifacts_dir = tmp_dir / "ml_artifacts"

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    main_module.app.dependency_overrides[get_db] = override_get_db

    Base.metadata.create_all(bind=test_engine)
    with TestClient(main_module.app) as test_client:
        yield test_client

    main_module.app.dependency_overrides.clear()
    db_module.engine = orig_db_engine
    db_module.SessionLocal = orig_db_session
    main_module.engine = orig_main_engine
    main_module.SessionLocal = orig_main_session
    if orig_artifacts_dir is not None:
        ml_engine.artifacts_dir = orig_artifacts_dir
    test_engine.dispose()


def test_health(client: TestClient):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["database"] == "connected"
    assert "ml_engine" in data


def test_locations_states_and_31_districts(client: TestClient):
    states_resp = client.get("/api/locations/states")
    assert states_resp.status_code == 200
    states = states_resp.json()
    assert any(s["name"] == "Karnataka" for s in states)

    create_resp = client.post(
        "/api/locations/states",
        json={"name": "Goa", "code": "GA", "country": "India"},
    )
    assert create_resp.status_code == 201
    assert create_resp.json()["code"] == "GA"

    dup_resp = client.post(
        "/api/locations/states",
        json={"name": "Goa", "code": "GA", "country": "India"},
    )
    assert dup_resp.status_code == 409

    districts_resp = client.get("/api/locations/districts?state_id=1")
    assert districts_resp.status_code == 200
    districts = districts_resp.json()
    assert len(districts) == 31
    assert all(d["city_count"] >= 1 and d["venue_count"] >= 1 for d in districts)


def test_locations_cities_and_venues(client: TestClient):
    districts = client.get("/api/locations/districts?state_id=1").json()
    bengaluru = next(d for d in districts if "Bengaluru" in d["name"])

    cities_resp = client.get(f"/api/locations/cities?district_id={bengaluru['id']}")
    assert cities_resp.status_code == 200
    cities = cities_resp.json()
    assert len(cities) >= 1
    assert cities[0]["district_name"] == bengaluru["name"]
    assert cities[0]["venue_count"] >= 1

    venues_resp = client.get(f"/api/locations/venues?district_id={bengaluru['id']}")
    assert venues_resp.status_code == 200
    assert len(venues_resp.json()) >= 1

    new_venue_resp = client.post(
        "/api/locations/venues",
        json={
            "city_id": cities[0]["id"],
            "name": "Test Civic Auditorium",
            "address": "MG Road, Bengaluru",
            "capacity": 2500,
            "venue_type": "Auditorium",
            "latitude": 12.975,
            "longitude": 77.605,
            "is_verified": False,
        },
    )
    assert new_venue_resp.status_code == 201
    created_venue = new_venue_resp.json()
    assert created_venue["name"] == "Test Civic Auditorium"
    assert created_venue["city_name"] == cities[0]["name"]

    search_resp = client.get("/api/locations/venues?search=Test Civic Auditorium")
    assert search_resp.status_code == 200
    assert any(v["id"] == created_venue["id"] for v in search_resp.json())


def test_events_search_filter_and_sort(client: TestClient):
    resp = client.get("/api/events?sort_by=crowd_desc&limit=10&offset=0")
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["total"] >= 10
    items = payload["items"]
    assert len(items) <= 10
    crowd_pcts = [e["crowd_percentage"] for e in items if e["crowd_percentage"] is not None]
    assert crowd_pcts == sorted(crowd_pcts, reverse=True)

    cat_resp = client.get("/api/events?category=Festivals&sort_by=date_asc")
    assert cat_resp.status_code == 200
    for ev in cat_resp.json()["items"]:
        assert ev["category"] == "Festivals"


def test_event_create_detail_observation_and_delete(client: TestClient):
    venues = client.get("/api/locations/venues").json()
    venue = venues[0]

    create_resp = client.post(
        "/api/events",
        json={
            "title": "Karnataka Tech & Cultural Expo",
            "description": "Annual regional showcase",
            "category": "Exhibitions",
            "venue_id": venue["id"],
            "event_date": "2026-11-15",
            "start_hour": 17,
            "duration_hours": 4.0,
            "data_source": "manual_observation",
        },
    )
    assert create_resp.status_code == 201
    ev = create_resp.json()
    assert ev["predicted_attendance"] is not None
    assert ev["crowd_percentage"] is not None
    assert ev["crowd_level"] in {"LOW", "MODERATE", "HIGH", "VERY HIGH", "OVER CAPACITY"}
    assert ev["uncertainty_low"] <= ev["predicted_attendance"] <= ev["uncertainty_high"]

    detail_resp = client.get(f"/api/events/{ev['id']}")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert len(detail["hourly_profile"]) == 24
    assert len(detail["peak_hours"]) >= 1
    assert len(detail["less_crowded_recommendations"]) >= 1
    assert isinstance(detail["venue_history"], list)
    assert isinstance(detail["nearby_events"], list)
    assert detail["data_sufficiency"] is not None

    observed_att = int(venue["capacity"] * 0.82)
    obs_resp = client.post(
        f"/api/events/{ev['id']}/observations",
        json={"actual_attendance": observed_att, "notes": "Gate counter tally"},
    )
    assert obs_resp.status_code == 200
    updated_ev = obs_resp.json()
    assert updated_ev["actual_attendance"] == observed_att
    assert updated_ev["crowd_percentage"] == pytest.approx(round((observed_att / venue["capacity"]) * 100.0, 2), abs=0.1)

    manual_records = client.get("/api/dataset/records?data_source=manual_observation&search=Gate counter tally").json()
    assert manual_records["total"] >= 1

    del_resp = client.delete(f"/api/events/{ev['id']}")
    assert del_resp.status_code == 200
    assert client.get(f"/api/events/{ev['id']}").status_code == 404


def test_predictions_and_model_comparison(client: TestClient):
    venues = client.get("/api/locations/venues").json()
    venue = venues[0]

    pred_resp = client.post(
        "/api/predictions/predict",
        json={
            "venue_id": venue["id"],
            "event_category": "Concerts",
            "venue_capacity": venue["capacity"],
            "event_date": "2026-12-20",
            "time_of_day": 19,
            "event_duration_hours": 3.5,
            "model_type": "random_forest",
            "save_prediction": True,
            "event_title": "Winter Music Night",
        },
    )
    assert pred_resp.status_code == 200
    pred = pred_resp.json()
    assert pred["prediction_id"] is not None
    assert pred["estimated_attendance"] >= 0
    assert pred["uncertainty_low"] <= pred["estimated_attendance"] <= pred["uncertainty_high"]
    assert len(pred["hourly_profile"]) == 24
    assert len(pred["model_comparison"]) >= 2
    for metrics in pred["model_comparison"].values():
        assert "mae" in metrics and "rmse" in metrics and "r2" in metrics
    assert len(pred["feature_contributions"]) >= 1
    assert pred["data_sufficiency"]["total_records"] > 0

    str_pred_resp = client.post(
        "/api/predictions/predict",
        json={
            "district_name": "Mysuru",
            "city_name": "Mysuru",
            "venue_name": "Mysore Palace Grounds",
            "event_category": "Festivals",
            "venue_capacity": 25000,
            "event_date": "2026-10-20",
            "time_of_day": 18,
            "event_duration_hours": 5.0,
            "model_type": "ensemble",
            "save_prediction": False,
        },
    )
    assert str_pred_resp.status_code == 200
    assert str_pred_resp.json()["prediction_id"] is None

    history_resp = client.get("/api/predictions/history?limit=10")
    assert history_resp.status_code == 200
    history = history_resp.json()
    assert any(h["id"] == pred["prediction_id"] for h in history)


def test_analytics_endpoints(client: TestClient):
    dash = client.get("/api/analytics/dashboard").json()
    assert dash["total_districts"] >= 31
    assert dash["total_venues"] >= 31
    assert dash["total_events"] >= 1
    assert dash["total_historical_records"] >= 100
    assert "best_model_name" in dash
    assert "best_model_r2" in dash
    assert "best_model_mae" in dash
    assert len(dash["crowd_level_distribution"]) == 5
    assert len(dash["district_summary"]) >= 31

    hist = client.get("/api/analytics/historical").json()
    assert len(hist["category_breakdown"]) >= 1
    assert len(hist["monthly_trends"]) >= 1
    assert len(hist["district_comparison"]) >= 1
    assert len(hist["model_runs"]) >= 2
    assert 1 <= len(hist["actual_vs_predicted"]) <= 25
    assert "data_sufficiency" in hist

    peak = client.get("/api/analytics/peak-hours").json()
    assert len(peak["hourly_aggregates"]) == 24
    assert len(peak["heatmap"]) == 7 * 24
    assert len(peak["top_peak_hours"]) >= 1
    assert len(peak["recommended_low_crowd_hours"]) >= 1

    map_data = client.get("/api/analytics/map").json()
    assert map_data["total"] >= 31
    first_marker = map_data["markers"][0]
    assert "latitude" in first_marker and "longitude" in first_marker
    assert "events" in first_marker


def test_dataset_crud_csv_and_ml_train(client: TestClient):
    rec_resp = client.get("/api/dataset/records?limit=10&offset=0")
    assert rec_resp.status_code == 200
    rec_data = rec_resp.json()
    assert rec_data["total"] >= 100
    assert "source_counts" in rec_data

    create_resp = client.post(
        "/api/dataset/records",
        json={
            "city_name": "Hubballi",
            "district_name": "Dharwad",
            "venue_name": "Nehru Stadium Hubballi",
            "event_category": "Sports events",
            "venue_capacity": 12000,
            "event_date": "2026-09-12",
            "time_of_day": 16,
            "event_duration_hours": 3.0,
            "actual_attendance": 8400,
            "data_source": "real_historical",
            "notes": "District championship match",
        },
    )
    assert create_resp.status_code == 201
    created_id = create_resp.json()["id"]
    assert create_resp.json()["crowd_percentage"] == 70.0

    export_resp = client.get("/api/dataset/export-csv")
    assert export_resp.status_code == 200
    assert "text/csv" in export_resp.headers["content-type"]
    assert "attachment" in export_resp.headers["content-disposition"]
    parsed_rows = list(csv.reader(io.StringIO(export_resp.text)))
    assert len(parsed_rows) > 10
    assert "city_name" in parsed_rows[0]

    csv_content = (
        "city_name,district_name,venue_name,event_category,venue_capacity,event_date,time_of_day,event_duration_hours,actual_attendance,data_source,notes\n"
        "Mysuru,Mysuru,Kalamandira,Concerts,1200,2026-08-15,19,2.5,960,real_historical,Valid CSV row\n"
        "Mysuru,Mysuru,Kalamandira,InvalidCategory,1200,2026-08-15,19,2.5,500,real_historical,Invalid row\n"
    )
    import_resp = client.post(
        "/api/dataset/import-csv",
        files={"file": ("upload.csv", csv_content.encode("utf-8"), "text/csv")},
    )
    assert import_resp.status_code == 200
    import_result = import_resp.json()
    assert import_result["inserted"] == 1
    assert len(import_result["errors"]) == 1

    del_resp = client.delete(f"/api/dataset/records/{created_id}")
    assert del_resp.status_code == 200

    status_resp = client.get("/api/ml/status")
    assert status_resp.status_code == 200
    train_resp = client.post("/api/ml/train")
    assert train_resp.status_code == 200


def test_settings_thresholds_validation_and_reclassification(client: TestClient):
    orig = client.get("/api/settings/thresholds").json()
    assert len(orig) == 5

    # Non-contiguous thresholds must fail validation
    bad_payload = {
        "thresholds": [
            {"level_name": "LOW", "min_pct": 0, "max_pct": 30, "color_hex": "#22c55e", "sort_order": 1},
            {"level_name": "MODERATE", "min_pct": 40, "max_pct": 70, "color_hex": "#eab308", "sort_order": 2},
            {"level_name": "HIGH", "min_pct": 70, "max_pct": 90, "color_hex": "#f97316", "sort_order": 3},
            {"level_name": "VERY HIGH", "min_pct": 90, "max_pct": 100, "color_hex": "#ef4444", "sort_order": 4},
            {"level_name": "OVER CAPACITY", "min_pct": 100, "max_pct": None, "color_hex": "#991b1b", "sort_order": 5},
        ]
    }
    bad_resp = client.put("/api/settings/thresholds", json=bad_payload)
    assert bad_resp.status_code == 422

    # Valid tighter thresholds should reclassify events
    new_payload = {
        "thresholds": [
            {"level_name": "LOW", "min_pct": 0, "max_pct": 25, "color_hex": "#22c55e", "sort_order": 1},
            {"level_name": "MODERATE", "min_pct": 25, "max_pct": 50, "color_hex": "#eab308", "sort_order": 2},
            {"level_name": "HIGH", "min_pct": 50, "max_pct": 75, "color_hex": "#f97316", "sort_order": 3},
            {"level_name": "VERY HIGH", "min_pct": 75, "max_pct": 95, "color_hex": "#ef4444", "sort_order": 4},
            {"level_name": "OVER CAPACITY", "min_pct": 95, "max_pct": None, "color_hex": "#991b1b", "sort_order": 5},
        ]
    }
    ok_resp = client.put("/api/settings/thresholds", json=new_payload)
    assert ok_resp.status_code == 200

    events_after = client.get("/api/events?limit=20").json()["items"]
    for ev in events_after:
        pct = ev["crowd_percentage"]
        if pct is not None:
            if pct < 25:
                assert ev["crowd_level"] == "LOW"
            elif pct < 50:
                assert ev["crowd_level"] == "MODERATE"
            elif pct < 75:
                assert ev["crowd_level"] == "HIGH"
            elif pct < 95:
                assert ev["crowd_level"] == "VERY HIGH"
            else:
                assert ev["crowd_level"] == "OVER CAPACITY"

    # Restore original thresholds
    restore_payload = {
        "thresholds": [
            {
                "level_name": t["level_name"],
                "min_pct": t["min_pct"],
                "max_pct": t["max_pct"],
                "color_hex": t["color_hex"],
                "sort_order": t["sort_order"],
            }
            for t in orig
        ]
    }
    assert client.put("/api/settings/thresholds", json=restore_payload).status_code == 200
