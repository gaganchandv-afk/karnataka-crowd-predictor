import json
from collections import defaultdict
from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.ml.engine import ml_engine
from app.models import (
    City,
    District,
    Event,
    HistoricalAttendance,
    MLModelRun,
    Venue,
)
from app.routers.utils import event_to_out, get_thresholds_dicts, get_venue_avg_attendance_map
from app.schemas import DATA_SOURCES

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])

MONTH_LABELS = [
    "",
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
]
DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def _get_latest_model_runs(db: Session) -> list[dict]:
    """Return the latest trained MLModelRun per model_name."""
    runs = db.query(MLModelRun).order_by(MLModelRun.trained_at.desc(), MLModelRun.id.desc()).all()
    seen = set()
    latest = []
    for run in runs:
        if run.model_name in seen:
            continue
        seen.add(run.model_name)
        try:
            importances = json.loads(run.feature_importances_json or "[]")
        except json.JSONDecodeError:
            importances = []
        latest.append(
            {
                "id": run.id,
                "model_name": run.model_name,
                "mae": round(float(run.mae), 2),
                "rmse": round(float(run.rmse), 2),
                "r2_score": round(float(run.r2_score), 4),
                "cv_r2_score": round(float(run.cv_r2_score), 4),
                "training_samples": run.training_samples,
                "real_samples": run.real_samples,
                "manual_samples": run.manual_samples,
                "synthetic_samples": run.synthetic_samples,
                "feature_importances": importances,
                "trained_at": run.trained_at.isoformat() if run.trained_at else None,
            }
        )
    latest.sort(key=lambda x: x["r2_score"], reverse=True)
    return latest


@router.get("/dashboard")
def get_dashboard_analytics(db: Session = Depends(get_db)):
    """Return top-level KPIs, crowd distribution, upcoming events, and district summaries."""
    thresholds = get_thresholds_dicts(db)

    total_districts = int(db.query(func.count(District.id)).scalar() or 0)
    total_venues = int(db.query(func.count(Venue.id)).scalar() or 0)
    total_events = int(db.query(func.count(Event.id)).scalar() or 0)
    total_historical_records = int(db.query(func.count(HistoricalAttendance.id)).scalar() or 0)

    events = (
        db.query(Event)
        .options(
            joinedload(Event.venue).joinedload(Venue.city),
            joinedload(Event.venue).joinedload(Venue.district),
        )
        .order_by(Event.event_date.asc(), Event.start_hour.asc())
        .all()
    )

    level_counts = {t["level_name"]: 0 for t in thresholds}
    crowd_pcts = []
    high_crowd_count = 0
    district_event_stats: dict[int, list[float]] = defaultdict(list)

    for ev in events:
        out = event_to_out(ev, thresholds)
        if out.crowd_percentage is not None:
            crowd_pcts.append(out.crowd_percentage)
            if ev.venue:
                district_event_stats[ev.venue.district_id].append(out.crowd_percentage)
        if out.crowd_level:
            level_counts[out.crowd_level] = level_counts.get(out.crowd_level, 0) + 1
            if out.crowd_level in {"HIGH", "VERY HIGH", "OVER CAPACITY"}:
                high_crowd_count += 1

    avg_crowd_percentage = round(sum(crowd_pcts) / len(crowd_pcts), 2) if crowd_pcts else 0.0

    crowd_level_distribution = [
        {
            "level": t["level_name"],
            "count": level_counts.get(t["level_name"], 0),
            "color_hex": t["color_hex"],
        }
        for t in thresholds
    ]

    today = date.today()
    upcoming_raw = [ev for ev in events if ev.event_date >= today][:8]
    if not upcoming_raw:
        upcoming_raw = events[-8:][::-1]
    upcoming_events = [event_to_out(ev, thresholds) for ev in upcoming_raw]

    source_rows = (
        db.query(HistoricalAttendance.data_source, func.count(HistoricalAttendance.id))
        .group_by(HistoricalAttendance.data_source)
        .all()
    )
    data_source_breakdown = {src: 0 for src in DATA_SOURCES}
    for src, cnt in source_rows:
        data_source_breakdown[src] = int(cnt)

    latest_runs = _get_latest_model_runs(db)
    if latest_runs:
        best = latest_runs[0]
        best_model_name = best["model_name"]
        best_model_r2 = best["r2_score"]
        best_model_mae = best["mae"]
    else:
        ml_status = ml_engine.get_status(db)
        best_model_name = ml_status.get("best_model_name", "Random Forest")
        best_model_r2 = float(ml_status.get("best_model_r2", 0.0) or 0.0)
        best_model_mae = float(ml_status.get("best_model_mae", 0.0) or 0.0)

    venue_counts_by_district = dict(
        db.query(Venue.district_id, func.count(Venue.id)).group_by(Venue.district_id).all()
    )
    districts = db.query(District).order_by(District.name.asc()).all()
    district_summary = []
    for d in districts:
        pct_list = district_event_stats.get(d.id, [])
        district_summary.append(
            {
                "district_id": d.id,
                "district_name": d.name,
                "region": d.region,
                "venue_count": int(venue_counts_by_district.get(d.id, 0)),
                "event_count": len(pct_list),
                "avg_crowd_percentage": round(sum(pct_list) / len(pct_list), 2) if pct_list else 0.0,
            }
        )
    district_summary.sort(key=lambda x: (-x["event_count"], x["district_name"]))

    return {
        "total_districts": total_districts,
        "total_venues": total_venues,
        "total_events": total_events,
        "total_historical_records": total_historical_records,
        "avg_crowd_percentage": avg_crowd_percentage,
        "high_crowd_events_count": high_crowd_count,
        "best_model_name": best_model_name,
        "best_model_r2": best_model_r2,
        "best_model_mae": best_model_mae,
        "crowd_level_distribution": crowd_level_distribution,
        "upcoming_events": upcoming_events,
        "data_source_breakdown": data_source_breakdown,
        "district_summary": district_summary,
    }


def _apply_historical_filters(
    query,
    db: Session,
    district_id: Optional[int],
    category: Optional[str],
    data_source: Optional[str],
):
    if district_id is not None:
        district = db.query(District).filter(District.id == district_id).first()
        if district:
            query = query.filter(HistoricalAttendance.district_name == district.name)
        else:
            query = query.filter(HistoricalAttendance.id == -1)
    if category and category.strip():
        query = query.filter(HistoricalAttendance.event_category == category.strip())
    if data_source and data_source.strip():
        query = query.filter(HistoricalAttendance.data_source == data_source.strip())
    return query


@router.get("/historical")
def get_historical_analytics(
    district_id: Optional[int] = Query(default=None),
    category: Optional[str] = Query(default=None),
    data_source: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Return historical aggregations, ML model comparison runs, and actual-vs-predicted samples."""
    thresholds = get_thresholds_dicts(db)
    base_query = _apply_historical_filters(
        db.query(HistoricalAttendance), db, district_id, category, data_source
    )
    records = base_query.order_by(HistoricalAttendance.event_date.desc(), HistoricalAttendance.id.desc()).all()

    cat_groups: dict[str, list[HistoricalAttendance]] = defaultdict(list)
    month_groups: dict[int, list[HistoricalAttendance]] = defaultdict(list)
    dist_groups: dict[str, list[HistoricalAttendance]] = defaultdict(list)
    src_groups: dict[str, list[HistoricalAttendance]] = defaultdict(list)

    for r in records:
        cat_groups[r.event_category].append(r)
        month_groups[r.month].append(r)
        dist_groups[r.district_name].append(r)
        src_groups[r.data_source].append(r)

    def _summarize(items: list[HistoricalAttendance]) -> dict:
        cnt = len(items)
        avg_att = round(sum(x.actual_attendance for x in items) / cnt) if cnt else 0
        avg_pct = round(sum(x.crowd_percentage for x in items) / cnt, 2) if cnt else 0.0
        return {"count": cnt, "avg_attendance": avg_att, "avg_crowd_percentage": avg_pct}

    category_breakdown = [
        {"category": k, **_summarize(v)}
        for k, v in sorted(cat_groups.items(), key=lambda kv: len(kv[1]), reverse=True)
    ]
    monthly_trends = [
        {"month": m, "month_label": MONTH_LABELS[m] if 1 <= m <= 12 else str(m), **_summarize(v)}
        for m, v in sorted(month_groups.items())
    ]
    district_comparison = [
        {"district_name": k, **_summarize(v)}
        for k, v in sorted(dist_groups.items(), key=lambda kv: _summarize(kv[1])["avg_crowd_percentage"], reverse=True)
    ]
    data_source_breakdown = [
        {"data_source": k, **_summarize(v)}
        for k, v in sorted(src_groups.items())
    ]

    sample_rows = records[:25]
    actual_vs_predicted = []
    for r in sample_rows:
        pred = ml_engine.predict(
            {
                "district_name": r.district_name,
                "city_name": r.city_name,
                "venue_name": r.venue_name,
                "venue_id": r.venue_id,
                "event_category": r.event_category,
                "venue_capacity": r.venue_capacity,
                "event_date": r.event_date,
                "time_of_day": r.time_of_day,
                "event_duration_hours": r.event_duration_hours,
                "historical_attendance": None,
                "model_type": "random_forest",
            },
            thresholds,
            db=db,
        )
        actual_vs_predicted.append(
            {
                "id": r.id,
                "label": f"{r.venue_name} ({r.event_date.isoformat()})",
                "venue_name": r.venue_name,
                "district_name": r.district_name,
                "event_category": r.event_category,
                "event_date": r.event_date.isoformat(),
                "actual_attendance": r.actual_attendance,
                "predicted_attendance": pred["estimated_attendance"],
                "crowd_percentage": round(float(r.crowd_percentage), 2),
                "predicted_crowd_percentage": pred["crowd_percentage"],
            }
        )

    return {
        "category_breakdown": category_breakdown,
        "monthly_trends": monthly_trends,
        "district_comparison": district_comparison,
        "data_source_breakdown": data_source_breakdown,
        "model_runs": _get_latest_model_runs(db),
        "actual_vs_predicted": actual_vs_predicted,
        "data_sufficiency": ml_engine.get_data_sufficiency(db),
    }


@router.get("/peak-hours")
def get_peak_hours_analytics(
    city_id: Optional[int] = Query(default=None),
    venue_id: Optional[int] = Query(default=None),
    category: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Return hourly aggregates (0..23), 7x24 heatmap, top peak hours, and low-crowd windows."""
    query = db.query(HistoricalAttendance)
    if city_id is not None:
        city = db.query(City).filter(City.id == city_id).first()
        if city:
            query = query.filter(HistoricalAttendance.city_name == city.name)
        else:
            query = query.filter(HistoricalAttendance.id == -1)
    if venue_id is not None:
        query = query.filter(HistoricalAttendance.venue_id == venue_id)
    if category and category.strip():
        query = query.filter(HistoricalAttendance.event_category == category.strip())

    rows = query.all()

    hour_buckets: dict[int, list[HistoricalAttendance]] = defaultdict(list)
    heatmap_buckets: dict[tuple[int, int], list[HistoricalAttendance]] = defaultdict(list)
    cat_hour_buckets: dict[str, dict[int, list[HistoricalAttendance]]] = defaultdict(lambda: defaultdict(list))

    for r in rows:
        h = int(r.time_of_day) % 24
        d = int(r.day_of_week) % 7
        hour_buckets[h].append(r)
        heatmap_buckets[(d, h)].append(r)
        cat_hour_buckets[r.event_category][h].append(r)

    hourly_aggregates = []
    for h in range(24):
        bucket = hour_buckets.get(h, [])
        cnt = len(bucket)
        avg_att = round(sum(x.actual_attendance for x in bucket) / cnt) if cnt else 0
        avg_pct = round(sum(x.crowd_percentage for x in bucket) / cnt, 2) if cnt else 0.0
        hourly_aggregates.append(
            {
                "hour": h,
                "label": f"{h:02d}:00",
                "avg_attendance": avg_att,
                "avg_crowd_pct": avg_pct,
                "event_count": cnt,
            }
        )

    heatmap = []
    for d in range(7):
        for h in range(24):
            bucket = heatmap_buckets.get((d, h), [])
            cnt = len(bucket)
            avg_att = round(sum(x.actual_attendance for x in bucket) / cnt) if cnt else 0
            avg_pct = round(sum(x.crowd_percentage for x in bucket) / cnt, 2) if cnt else 0.0
            heatmap.append(
                {
                    "day_of_week": d,
                    "day_name": DAY_NAMES[d],
                    "hour": h,
                    "label": f"{h:02d}:00",
                    "avg_attendance": avg_att,
                    "avg_crowd_pct": avg_pct,
                    "event_count": cnt,
                }
            )

    active_hours = [item for item in hourly_aggregates if item["event_count"] > 0]
    pool_for_peak = active_hours if active_hours else hourly_aggregates
    top_peak_hours = sorted(pool_for_peak, key=lambda x: (-x["avg_crowd_pct"], -x["event_count"]))[:4]

    daytime_active = [item for item in active_hours if 6 <= item["hour"] <= 22]
    pool_for_low = daytime_active if daytime_active else (active_hours if active_hours else hourly_aggregates)
    recommended_low_crowd_hours = sorted(pool_for_low, key=lambda x: (x["avg_crowd_pct"], x["hour"]))[:4]

    category_peak_summary = []
    for cat, h_map in sorted(cat_hour_buckets.items()):
        best_h = None
        best_pct = -1.0
        best_att = 0
        total_cat = sum(len(v) for v in h_map.values())
        for h, bucket in h_map.items():
            avg_pct = sum(x.crowd_percentage for x in bucket) / len(bucket)
            if avg_pct > best_pct:
                best_pct = avg_pct
                best_h = h
                best_att = round(sum(x.actual_attendance for x in bucket) / len(bucket))
        if best_h is not None:
            category_peak_summary.append(
                {
                    "category": cat,
                    "peak_hour": best_h,
                    "peak_label": f"{best_h:02d}:00",
                    "avg_crowd_pct": round(best_pct, 2),
                    "avg_attendance": best_att,
                    "event_count": total_cat,
                }
            )

    return {
        "hourly_aggregates": hourly_aggregates,
        "heatmap": heatmap,
        "top_peak_hours": top_peak_hours,
        "recommended_low_crowd_hours": recommended_low_crowd_hours,
        "category_peak_summary": category_peak_summary,
    }


@router.get("/map")
def get_map_analytics(
    district_id: Optional[int] = Query(default=None),
    city_id: Optional[int] = Query(default=None),
    category: Optional[str] = Query(default=None),
    crowd_level: Optional[str] = Query(default=None),
    event_date: Optional[date] = Query(default=None, alias="date"),
    db: Session = Depends(get_db),
):
    """Return venue markers with coordinates, events, latest crowd metrics, and historical averages."""
    thresholds = get_thresholds_dicts(db)

    venue_query = db.query(Venue).options(
        joinedload(Venue.city),
        joinedload(Venue.district),
        joinedload(Venue.events),
    )
    if district_id is not None:
        venue_query = venue_query.filter(Venue.district_id == district_id)
    if city_id is not None:
        venue_query = venue_query.filter(Venue.city_id == city_id)

    venues = venue_query.order_by(Venue.name.asc()).all()
    avg_map = get_venue_avg_attendance_map(db, [v.id for v in venues])

    has_event_filter = any([category, crowd_level, event_date is not None])
    target_level = crowd_level.strip().upper() if crowd_level and crowd_level.strip() else None
    today = date.today()

    markers = []
    for v in venues:
        matched_events = []
        for ev in sorted(v.events, key=lambda e: (e.event_date, e.start_hour)):
            if category and category.strip() and ev.category != category.strip():
                continue
            if event_date is not None and ev.event_date != event_date:
                continue
            out = event_to_out(ev, thresholds)
            if target_level and (not out.crowd_level or out.crowd_level.upper() != target_level):
                continue
            matched_events.append(out)

        if has_event_filter and not matched_events:
            continue

        upcoming = [e for e in matched_events if e.event_date >= today]
        representative = upcoming[0] if upcoming else (matched_events[-1] if matched_events else None)

        markers.append(
            {
                "venue_id": v.id,
                "venue_name": v.name,
                "address": v.address,
                "venue_type": v.venue_type,
                "capacity": v.capacity,
                "latitude": v.latitude,
                "longitude": v.longitude,
                "is_verified": v.is_verified,
                "city_id": v.city_id,
                "city_name": v.city.name if v.city else "",
                "district_id": v.district_id,
                "district_name": v.district.name if v.district else "",
                "latest_crowd_percentage": representative.crowd_percentage if representative else None,
                "latest_crowd_level": representative.crowd_level if representative else None,
                "avg_historical_attendance": avg_map.get(v.id),
                "event_count": len(matched_events),
                "events": matched_events,
            }
        )

    return {"markers": markers, "total": len(markers)}
