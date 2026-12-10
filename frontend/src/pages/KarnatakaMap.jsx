import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { motion } from 'framer-motion';
import {
  MapPin,
  Filter,
  Layers,
  Calendar,
  Users,
  Compass,
  RotateCcw,
  ExternalLink,
  Sparkles,
  Building2,
} from 'lucide-react';
import { api } from '../api/client';
import { useThresholds } from '../context/ThresholdContext';
import { GlassCard } from '../components/GlassCard';
import { PageHeader } from '../components/PageHeader';
import { CrowdBadge } from '../components/CrowdBadge';
import { PanelSkeleton } from '../components/SkeletonLoader';
import { ErrorState } from '../components/ErrorState';

const KARNATAKA_CENTER = [15.3173, 75.7139];
const KARNATAKA_ZOOM = 7;

const EVENT_CATEGORIES = [
  'Festivals',
  'Concerts',
  'Sports events',
  'College festivals',
  'Exhibitions',
  'Religious gatherings',
  'Tourist attractions',
  'Public events',
];

const CROWD_LEVELS = ['LOW', 'MODERATE', 'HIGH', 'VERY HIGH', 'OVER CAPACITY'];

const LEVEL_COLORS = {
  LOW: '#10b981',
  MODERATE: '#38bdf8',
  HIGH: '#f59e0b',
  'VERY HIGH': '#f97316',
  'OVER CAPACITY': '#ef4444',
};

function MapController({ focus }) {
  const map = useMap();

  useEffect(() => {
    if (!focus) return;
    map.flyTo([focus.lat, focus.lng], focus.zoom, { duration: 0.85 });
  }, [focus, map]);

  return null;
}

function normalizeMapResponse(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  return raw.venues || raw.markers || raw.items || raw.locations || [];
}

export default function KarnatakaMap() {
  const { thresholds, classifyPercentage, getLevelColor } = useThresholds();

  const [districts, setDistricts] = useState([]);
  const [cities, setCities] = useState([]);
  const [rawMarkers, setRawMarkers] = useState([]);

  const [districtId, setDistrictId] = useState('');
  const [cityId, setCityId] = useState('');
  const [category, setCategory] = useState('');
  const [crowdLevel, setCrowdLevel] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [densityOverlay, setDensityOverlay] = useState(true);

  const [selectedVenueId, setSelectedVenueId] = useState(null);
  const [mapFocus, setMapFocus] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Load districts once on mount
  useEffect(() => {
    let active = true;
    api
      .getDistricts()
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : res?.districts || res?.items || [];
        setDistricts(list);
      })
      .catch(() => {
        // Non-fatal; districts dropdown remains empty until retry
      });
    return () => {
      active = false;
    };
  }, []);

  // Load cities whenever district changes
  useEffect(() => {
    let active = true;
    api
      .getCities(districtId || undefined)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : res?.cities || res?.items || [];
        setCities(list);
      })
      .catch(() => {
        if (active) setCities([]);
      });
    return () => {
      active = false;
    };
  }, [districtId]);

  const fetchMapData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getMapData({
        district_id: districtId || undefined,
        city_id: cityId || undefined,
        category: category || undefined,
        crowd_level: crowdLevel || undefined,
        date: dateFilter || undefined,
      });
      setRawMarkers(normalizeMapResponse(res));
    } catch (err) {
      setError(err.message || 'Failed to load Karnataka map data.');
    } finally {
      setLoading(false);
    }
  }, [districtId, cityId, category, crowdLevel, dateFilter]);

  useEffect(() => {
    fetchMapData();
  }, [fetchMapData]);

  // Normalize and apply defensive client-side filtering in case backend ignores any optional filter
  const markers = useMemo(() => {
    return rawMarkers
      .map((item) => {
        const lat = Number(item.latitude ?? item.lat);
        const lng = Number(item.longitude ?? item.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

        const events = Array.isArray(item.events)
          ? item.events
          : Array.isArray(item.upcoming_events)
          ? item.upcoming_events
          : item.active_event
          ? [item.active_event]
          : [];

        const primaryEvent = events[0] || null;
        const rawPct =
          item.latest_crowd_percentage ??
          item.crowd_percentage ??
          item.predicted_crowd_percentage ??
          item.avg_crowd_percentage ??
          primaryEvent?.crowd_percentage ??
          0;
        const pct = Number(rawPct) || 0;
        const resolvedLevel =
          item.latest_crowd_level || item.crowd_level || primaryEvent?.crowd_level || classifyPercentage(pct);

        return {
          ...item,
          id: item.venue_id ?? item.id,
          name: item.venue_name || item.name || 'Unnamed Venue',
          city_name: item.city_name || item.city || '',
          district_name: item.district_name || item.district || '',
          capacity: Number(item.capacity ?? item.venue_capacity ?? 0),
          predicted_attendance:
            item.predicted_attendance ??
            item.estimated_attendance ??
            primaryEvent?.predicted_attendance ??
            null,
          crowd_percentage: pct,
          crowd_level: resolvedLevel,
          latitude: lat,
          longitude: lng,
          events,
        };
      })
      .filter(Boolean)
      .filter((m) => {
        if (districtId && m.district_id && String(m.district_id) !== String(districtId)) return false;
        if (cityId && m.city_id && String(m.city_id) !== String(cityId)) return false;
        if (crowdLevel && m.crowd_level !== crowdLevel) return false;
        if (category) {
          const matchesCat =
            m.category === category ||
            m.primary_category === category ||
            m.events.some((ev) => ev.category === category);
          if (!matchesCat && m.events.length > 0) return false;
        }
        return true;
      });
  }, [rawMarkers, districtId, cityId, crowdLevel, category, classifyPercentage]);

  const stats = useMemo(() => {
    const total = markers.length;
    const avgPct =
      total > 0
        ? markers.reduce((acc, m) => acc + (Number(m.crowd_percentage) || 0), 0) / total
        : 0;
    const hotspots = markers.filter((m) =>
      ['HIGH', 'VERY HIGH', 'OVER CAPACITY'].includes(m.crowd_level)
    ).length;
    const districtSet = new Set(markers.map((m) => m.district_name).filter(Boolean));
    return { total, avgPct, hotspots, districtCount: districtSet.size };
  }, [markers]);

  const handleDistrictChange = (val) => {
    setDistrictId(val);
    setCityId('');
    const dist = districts.find((d) => String(d.id) === String(val));
    if (dist && Number.isFinite(Number(dist.latitude)) && Number.isFinite(Number(dist.longitude))) {
      setMapFocus({ lat: Number(dist.latitude), lng: Number(dist.longitude), zoom: 9, key: Date.now() });
    } else if (!val) {
      setMapFocus({ lat: KARNATAKA_CENTER[0], lng: KARNATAKA_CENTER[1], zoom: KARNATAKA_ZOOM, key: Date.now() });
    }
  };

  const handleResetFilters = () => {
    setDistrictId('');
    setCityId('');
    setCategory('');
    setCrowdLevel('');
    setDateFilter('');
    setSelectedVenueId(null);
    setMapFocus({
      lat: KARNATAKA_CENTER[0],
      lng: KARNATAKA_CENTER[1],
      zoom: KARNATAKA_ZOOM,
      key: Date.now(),
    });
  };

  const handleFocusVenue = (venue) => {
    setSelectedVenueId(venue.id);
    setMapFocus({
      lat: venue.latitude,
      lng: venue.longitude,
      zoom: 13,
      key: Date.now(),
    });
  };

  const resolveColor = (level) => LEVEL_COLORS[level] || getLevelColor(level) || '#38bdf8';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Karnataka Crowd Heatmap"
        subtitle="Interactive OpenStreetMap geospatial intelligence across all 31 districts of Karnataka — zero proprietary map API keys."
        badge="OpenStreetMap + Leaflet"
        action={
          <button
            type="button"
            onClick={() =>
              setMapFocus({
                lat: KARNATAKA_CENTER[0],
                lng: KARNATAKA_CENTER[1],
                zoom: KARNATAKA_ZOOM,
                key: Date.now(),
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-800/90 hover:bg-navy-700 border border-slate-700/70 text-xs font-semibold text-slate-200 transition"
          >
            <Compass className="w-4 h-4 text-electric-400" />
            Reset Karnataka View
          </button>
        }
      />

      {/* Quick Geospatial KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard className="p-4" delay={0.02}>
          <p className="text-xs text-slate-400 uppercase tracking-wider">Mapped Venues</p>
          <p className="text-2xl font-display font-bold text-white mt-1">{stats.total}</p>
          <p className="text-[11px] text-slate-400 mt-1">Across {stats.districtCount} districts</p>
        </GlassCard>
        <GlassCard className="p-4" delay={0.05}>
          <p className="text-xs text-slate-400 uppercase tracking-wider">Mean Crowd Load</p>
          <p className="text-2xl font-display font-bold text-electric-400 mt-1">
            {stats.avgPct.toFixed(1)}%
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Filtered venues average</p>
        </GlassCard>
        <GlassCard className="p-4" delay={0.08}>
          <p className="text-xs text-slate-400 uppercase tracking-wider">Congestion Hotspots</p>
          <p className="text-2xl font-display font-bold text-amber-400 mt-1">{stats.hotspots}</p>
          <p className="text-[11px] text-slate-400 mt-1">High / Very High / Over Capacity</p>
        </GlassCard>
        <GlassCard className="p-4" delay={0.11}>
          <p className="text-xs text-slate-400 uppercase tracking-wider">Tile Provider</p>
          <p className="text-lg font-display font-bold text-emerald-400 mt-1.5">OpenStreetMap</p>
          <p className="text-[11px] text-slate-400 mt-1">100% API-key-free tiles</p>
        </GlassCard>
      </div>

      {/* Filters Bar */}
      <GlassCard className="p-4" delay={0.12}>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Filter className="w-4 h-4 text-electric-400" />
            Geospatial Filters
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none px-3 py-1.5 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs font-medium text-slate-200 hover:border-electric-400/50 transition">
              <input
                type="checkbox"
                checked={densityOverlay}
                onChange={(e) => setDensityOverlay(e.target.checked)}
                className="accent-sky-400 rounded"
              />
              <Layers className="w-3.5 h-3.5 text-violet-400" />
              Crowd Density Bubble Overlay
            </label>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-xs font-medium text-slate-300 border border-slate-700/60 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear Filters
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">District (31)</label>
            <select
              value={districtId}
              onChange={(e) => handleDistrictChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            >
              <option value="">All Districts</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">City / Town</label>
            <select
              value={cityId}
              onChange={(e) => setCityId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            >
              <option value="">All Cities</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Event Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            >
              <option value="">All Categories</option>
              {EVENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Crowd Level</label>
            <select
              value={crowdLevel}
              onChange={(e) => setCrowdLevel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            >
              <option value="">All Crowd Levels</option>
              {CROWD_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Event Date</label>
            <div className="relative">
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
              />
            </div>
          </div>
        </div>
      </GlassCard>

      {error && <ErrorState title="Map Data Error" message={error} onRetry={fetchMapData} />}

      {/* Main Map + Venue Directory Split */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-4">
          {loading ? (
            <PanelSkeleton height="h-[520px]" />
          ) : (
            <GlassCard className="p-2 overflow-hidden" delay={0.15}>
              <div className="h-[520px] w-full rounded-xl overflow-hidden relative z-0">
                <MapContainer
                  center={KARNATAKA_CENTER}
                  zoom={KARNATAKA_ZOOM}
                  scrollWheelZoom
                  className="h-full w-full"
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <MapController focus={mapFocus} />

                  {markers.map((venue) => {
                    const color = resolveColor(venue.crowd_level);
                    const pct = Number(venue.crowd_percentage) || 0;
                    const isSelected = String(selectedVenueId) === String(venue.id);
                    const outerRadius = Math.max(14, Math.min(38, 12 + (pct / 100) * 22));
                    const coreRadius = isSelected ? 10 : densityOverlay ? 8 : 7;

                    return (
                      <React.Fragment key={venue.id}>
                        {densityOverlay && (
                          <CircleMarker
                            center={[venue.latitude, venue.longitude]}
                            radius={outerRadius}
                            pathOptions={{
                              color,
                              fillColor: color,
                              fillOpacity: isSelected ? 0.34 : 0.2,
                              weight: isSelected ? 2 : 1,
                              opacity: 0.45,
                            }}
                          />
                        )}
                        <CircleMarker
                          center={[venue.latitude, venue.longitude]}
                          radius={coreRadius}
                          pathOptions={{
                            color: isSelected ? '#ffffff' : color,
                            fillColor: color,
                            fillOpacity: 0.9,
                            weight: isSelected ? 3 : 2,
                          }}
                          eventHandlers={{
                            click: () => setSelectedVenueId(venue.id),
                          }}
                        >
                          <Popup minWidth={260} maxWidth={320}>
                            <div className="space-y-2.5 text-slate-100 p-0.5">
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <h3 className="font-display font-bold text-sm text-white leading-snug">
                                    {venue.name}
                                  </h3>
                                </div>
                                <p className="text-[11px] text-slate-400 mt-0.5">
                                  {venue.city_name}
                                  {venue.district_name ? ` · ${venue.district_name} District` : ''}
                                </p>
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-700/70">
                                <CrowdBadge level={venue.crowd_level} percentage={pct} />
                                <span className="text-[11px] text-slate-300 font-medium">
                                  Cap: {venue.capacity.toLocaleString('en-IN')}
                                </span>
                              </div>

                              {venue.predicted_attendance !== null && (
                                <div className="text-xs text-slate-300 flex items-center gap-1.5">
                                  <Users className="w-3.5 h-3.5 text-electric-400" />
                                  <span>
                                    Est. Crowd:{' '}
                                    <strong className="text-white">
                                      {Number(venue.predicted_attendance).toLocaleString('en-IN')}
                                    </strong>
                                  </span>
                                </div>
                              )}

                              {venue.events.length > 0 ? (
                                <div className="space-y-1.5 pt-1 border-t border-slate-700/70">
                                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                                    Active / Upcoming Events
                                  </p>
                                  {venue.events.slice(0, 3).map((ev) => (
                                    <div
                                      key={ev.id}
                                      className="flex items-center justify-between gap-2 text-[11px] bg-slate-900/90 px-2 py-1.5 rounded-lg border border-slate-700/60"
                                    >
                                      <div className="min-w-0">
                                        <p className="font-medium text-slate-100 truncate">
                                          {ev.title}
                                        </p>
                                        <p className="text-[10px] text-slate-400">
                                          {ev.category} · {ev.event_date}
                                        </p>
                                      </div>
                                      <Link
                                        to={`/events/${ev.id}`}
                                        className="shrink-0 text-electric-400 hover:text-sky-300 font-semibold inline-flex items-center gap-0.5"
                                      >
                                        View <ExternalLink className="w-3 h-3" />
                                      </Link>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-[11px] text-slate-400 italic">
                                  No scheduled events match the active date/category filter.
                                </p>
                              )}

                              <div className="pt-1 flex items-center justify-between gap-2">
                                <Link
                                  to={`/predict?venue_id=${venue.id}`}
                                  className="w-full text-center px-3 py-1.5 rounded-lg bg-gradient-to-r from-electric-500 to-violet-500 text-white text-xs font-semibold hover:opacity-95 transition inline-flex items-center justify-center gap-1.5"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  Predict Crowd Here
                                </Link>
                              </div>
                            </div>
                          </Popup>
                        </CircleMarker>
                      </React.Fragment>
                    );
                  })}
                </MapContainer>
              </div>
            </GlassCard>
          )}

          {/* Color Legend */}
          <GlassCard className="p-4" delay={0.18}>
            <div className="flex items-center justify-between flex-wrap gap-3">
              <span className="text-xs font-semibold text-slate-300">
                Crowd Severity Legend (Active Thresholds)
              </span>
              <div className="flex items-center gap-3 flex-wrap">
                {thresholds
                  .slice()
                  .sort((a, b) => a.sort_order - b.sort_order)
                  .map((t) => {
                    const color = resolveColor(t.level_name);
                    const range =
                      t.max_pct === null || t.max_pct === undefined
                        ? `>${t.min_pct}%`
                        : `${t.min_pct}–${t.max_pct}%`;
                    return (
                      <div key={t.level_name} className="flex items-center gap-1.5 text-xs">
                        <span
                          className="w-3 h-3 rounded-full inline-block border border-white/20"
                          style={{ backgroundColor: color }}
                        />
                        <span className="font-semibold text-slate-200">{t.level_name}</span>
                        <span className="text-slate-400 text-[11px]">({range})</span>
                      </div>
                    );
                  })}
              </div>
            </div>
          </GlassCard>
        </div>

        {/* Filtered Venues Summary Sidebar */}
        <GlassCard className="p-4 flex flex-col h-[600px]" delay={0.2}>
          <div className="flex items-center justify-between pb-3 border-b border-slate-700/60">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-electric-400" />
              <h2 className="font-display font-bold text-sm text-white">
                Filtered Venues ({markers.length})
              </h2>
            </div>
            <span className="text-[11px] text-slate-400">Click to fly</span>
          </div>

          <div className="flex-1 overflow-y-auto pr-1 mt-3 space-y-2.5">
            {loading ? (
              <div className="space-y-2.5">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="h-20 rounded-xl bg-slate-800/60 animate-pulse" />
                ))}
              </div>
            ) : markers.length === 0 ? (
              <div className="text-center py-14 px-4">
                <MapPin className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-300">No venues match filters</p>
                <p className="text-xs text-slate-400 mt-1">
                  Try clearing date or crowd level filters to inspect all Karnataka venues.
                </p>
              </div>
            ) : (
              markers.map((venue, idx) => {
                const isSelected = String(selectedVenueId) === String(venue.id);
                return (
                  <motion.div
                    key={venue.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, delay: Math.min(idx * 0.02, 0.3) }}
                    onClick={() => handleFocusVenue(venue)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') handleFocusVenue(venue);
                    }}
                    className={`p-3 rounded-xl border transition cursor-pointer ${
                      isSelected
                        ? 'bg-electric-500/15 border-electric-400/60 shadow-glow'
                        : 'bg-navy-900/60 border-slate-800/80 hover:border-slate-600/80 hover:bg-navy-800/70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{venue.name}</p>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {venue.city_name}
                          {venue.district_name ? `, ${venue.district_name}` : ''}
                        </p>
                      </div>
                      <CrowdBadge
                        level={venue.crowd_level}
                        percentage={venue.crowd_percentage}
                        showDot={false}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
                      <span>Cap: {venue.capacity.toLocaleString('en-IN')}</span>
                      <div className="flex items-center gap-2">
                        {venue.events[0] && (
                          <Link
                            to={`/events/${venue.events[0].id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="text-slate-300 hover:text-white underline decoration-slate-600"
                          >
                            Event
                          </Link>
                        )}
                        <Link
                          to={`/predict?venue_id=${venue.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-electric-400 hover:text-sky-300 font-semibold"
                        >
                          Predict →
                        </Link>
                      </div>
                    </div>
                  </motion.div>
                );
              })
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
