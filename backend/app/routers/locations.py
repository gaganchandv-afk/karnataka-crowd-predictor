from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import City, District, State, Venue
from app.routers.utils import get_venue_avg_attendance_map
from app.schemas import CityOut, DistrictOut, StateCreate, StateOut, VenueCreate, VenueOut

router = APIRouter(prefix="/api/locations", tags=["Locations"])


@router.get("/states", response_model=List[StateOut])
def list_states(db: Session = Depends(get_db)):
    """Return all configured states."""
    return db.query(State).order_by(State.name.asc()).all()


@router.post("/states", response_model=StateOut, status_code=status.HTTP_201_CREATED)
def create_state(payload: StateCreate, db: Session = Depends(get_db)):
    """Create a new state."""
    existing = (
        db.query(State)
        .filter(or_(func.lower(State.name) == payload.name.strip().lower(), func.lower(State.code) == payload.code.strip().lower()))
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="State with this name or code already exists.")

    state = State(
        name=payload.name.strip(),
        code=payload.code.strip().upper(),
        country=payload.country.strip(),
    )
    db.add(state)
    db.commit()
    db.refresh(state)
    return state


@router.get("/districts", response_model=List[DistrictOut])
def list_districts(
    state_id: Optional[int] = Query(default=1),
    db: Session = Depends(get_db),
):
    """Return districts (defaulting to Karnataka state_id=1) with city and venue counts."""
    city_counts = dict(
        db.query(City.district_id, func.count(City.id)).group_by(City.district_id).all()
    )
    venue_counts = dict(
        db.query(Venue.district_id, func.count(Venue.id)).group_by(Venue.district_id).all()
    )

    query = db.query(District)
    if state_id is not None:
        query = query.filter(District.state_id == state_id)
    districts = query.order_by(District.name.asc()).all()

    return [
        DistrictOut(
            id=d.id,
            state_id=d.state_id,
            name=d.name,
            region=d.region,
            latitude=d.latitude,
            longitude=d.longitude,
            city_count=int(city_counts.get(d.id, 0)),
            venue_count=int(venue_counts.get(d.id, 0)),
        )
        for d in districts
    ]


@router.get("/cities", response_model=List[CityOut])
def list_cities(
    district_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Return cities optionally filtered by district_id with district_name and venue_count."""
    venue_counts = dict(
        db.query(Venue.city_id, func.count(Venue.id)).group_by(Venue.city_id).all()
    )

    query = db.query(City).options(joinedload(City.district))
    if district_id is not None:
        query = query.filter(City.district_id == district_id)
    cities = query.order_by(City.name.asc()).all()

    return [
        CityOut(
            id=c.id,
            district_id=c.district_id,
            district_name=c.district.name if c.district else "",
            name=c.name,
            latitude=c.latitude,
            longitude=c.longitude,
            venue_count=int(venue_counts.get(c.id, 0)),
        )
        for c in cities
    ]


@router.get("/venues", response_model=List[VenueOut])
def list_venues(
    district_id: Optional[int] = Query(default=None),
    city_id: Optional[int] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Return venues with optional district, city, and text search filters."""
    query = (
        db.query(Venue)
        .join(City, Venue.city_id == City.id)
        .join(District, Venue.district_id == District.id)
        .options(joinedload(Venue.city), joinedload(Venue.district))
    )

    if district_id is not None:
        query = query.filter(Venue.district_id == district_id)
    if city_id is not None:
        query = query.filter(Venue.city_id == city_id)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Venue.name.ilike(pattern),
                Venue.address.ilike(pattern),
                Venue.venue_type.ilike(pattern),
                City.name.ilike(pattern),
                District.name.ilike(pattern),
            )
        )

    venues = query.order_by(Venue.name.asc()).all()
    avg_map = get_venue_avg_attendance_map(db, [v.id for v in venues])

    return [
        VenueOut(
            id=v.id,
            city_id=v.city_id,
            city_name=v.city.name if v.city else "",
            district_id=v.district_id,
            district_name=v.district.name if v.district else "",
            name=v.name,
            address=v.address,
            capacity=v.capacity,
            venue_type=v.venue_type,
            latitude=v.latitude,
            longitude=v.longitude,
            is_verified=v.is_verified,
            avg_historical_attendance=avg_map.get(v.id),
        )
        for v in venues
    ]


@router.post("/venues", response_model=VenueOut, status_code=status.HTTP_201_CREATED)
def create_venue(payload: VenueCreate, db: Session = Depends(get_db)):
    """Create a new venue linked to an existing city and district."""
    city = db.query(City).options(joinedload(City.district)).filter(City.id == payload.city_id).first()
    if not city:
        raise HTTPException(status_code=404, detail=f"City with id {payload.city_id} not found.")

    district_id = payload.district_id if payload.district_id is not None else city.district_id
    if district_id != city.district_id:
        raise HTTPException(
            status_code=400,
            detail="district_id does not match the district of the specified city_id.",
        )

    venue = Venue(
        city_id=city.id,
        district_id=district_id,
        name=payload.name.strip(),
        address=payload.address.strip(),
        capacity=payload.capacity,
        venue_type=payload.venue_type.strip(),
        latitude=payload.latitude,
        longitude=payload.longitude,
        is_verified=payload.is_verified,
    )
    db.add(venue)
    db.commit()
    db.refresh(venue)

    return VenueOut(
        id=venue.id,
        city_id=venue.city_id,
        city_name=city.name,
        district_id=venue.district_id,
        district_name=city.district.name if city.district else "",
        name=venue.name,
        address=venue.address,
        capacity=venue.capacity,
        venue_type=venue.venue_type,
        latitude=venue.latitude,
        longitude=venue.longitude,
        is_verified=venue.is_verified,
        avg_historical_attendance=None,
    )
