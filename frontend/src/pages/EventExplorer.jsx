import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Search,
  Plus,
  FilterX,
  Calendar,
  Clock,
  MapPin,
  Users,
  ArrowRight,
  X,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { api } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { GlassCard } from '../components/GlassCard';
import { CrowdBadge } from '../components/CrowdBadge';
import { CardSkeleton } from '../components/SkeletonLoader';
import { ErrorState } from '../components/ErrorState';
import { useThresholds } from '../context/ThresholdContext';
import {
  CROWD_LEVELS,
  DATA_SOURCE_META,
  EVENT_CATEGORIES,
  formatDate,
  formatNumber,
  formatShortHour,
} from '../utils/constants';

const INITIAL_FILTERS = {
  search: '',
  district_id: '',
  city_id: '',
  category: '',
  crowd_level: '',
  date_from: '',
  date_to: '',
  sort_by: 'date_asc',
};

const PAGE_SIZE = 18;

export default function EventExplorer() {
  const { classifyPercentage, getLevelColor } = useThresholds();

  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [districts, setDistricts] = useState([]);
  const [cities, setCities] = useState([]);
  const [events, setEvents] = useState([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add Event Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [modalCities, setModalCities] = useState([]);
  const [modalVenues, setModalVenues] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [newEvent, setNewEvent] = useState({
    title: '',
    description: '',
    category: EVENT_CATEGORIES[0],
    district_id: '',
    city_id: '',
    venue_id: '',
    event_date: new Date().toISOString().slice(0, 10),
    start_hour: 18,
    duration_hours: 3,
  });

  // Load 31 Karnataka districts
  useEffect(() => {
    api
      .getDistricts(1)
      .then((data) => setDistricts(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  // Load cascading cities when filter district changes
  useEffect(() => {
    if (!filters.district_id) {
      setCities([]);
      return;
    }
    api
      .getCities(filters.district_id)
      .then((data) => setCities(Array.isArray(data) ? data : []))
      .catch(() => setCities([]));
  }, [filters.district_id]);

  // Load events whenever filters or offset change
  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getEvents({
        ...filters,
        limit: PAGE_SIZE,
        offset,
      });
      const items = Array.isArray(res) ? res : res?.items || [];
      const count = Array.isArray(res) ? res.length : res?.total ?? items.length;
      setEvents(items);
      setTotal(count);
    } catch (err) {
      setError(err.message || 'Failed to load Karnataka events.');
    } finally {
      setLoading(false);
    }
  }, [filters, offset]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchEvents();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchEvents]);

  const updateFilter = (key, value) => {
    setOffset(0);
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'district_id') {
        next.city_id = '';
      }
      return next;
    });
  };

  const clearFilters = () => {
    setOffset(0);
    setFilters(INITIAL_FILTERS);
  };

  // Add Event Modal cascading locations
  useEffect(() => {
    if (!modalOpen) return;
    if (!newEvent.district_id && districts.length > 0) {
      const defaultDist = districts.find((d) => d.name.includes('Bengaluru')) || districts[0];
      setNewEvent((prev) => ({ ...prev, district_id: String(defaultDist.id) }));
    }
  }, [modalOpen, districts, newEvent.district_id]);

  useEffect(() => {
    if (!modalOpen || !newEvent.district_id) {
      setModalCities([]);
      return;
    }
    api
      .getCities(newEvent.district_id)
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setModalCities(list);
        if (list.length > 0) {
          setNewEvent((prev) => ({
            ...prev,
            city_id: list.some((c) => String(c.id) === String(prev.city_id))
              ? prev.city_id
              : String(list[0].id),
          }));
        } else {
          setNewEvent((prev) => ({ ...prev, city_id: '', venue_id: '' }));
        }
      })
      .catch(() => setModalCities([]));
  }, [modalOpen, newEvent.district_id]);

  useEffect(() => {
    if (!modalOpen || !newEvent.city_id) {
      setModalVenues([]);
      return;
    }
    api
      .getVenues({ city_id: newEvent.city_id })
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setModalVenues(list);
        if (list.length > 0) {
          setNewEvent((prev) => ({
            ...prev,
            venue_id: list.some((v) => String(v.id) === String(prev.venue_id))
              ? prev.venue_id
              : String(list[0].id),
          }));
        } else {
          setNewEvent((prev) => ({ ...prev, venue_id: '' }));
        }
      })
      .catch(() => setModalVenues([]));
  }, [modalOpen, newEvent.city_id]);

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    if (!newEvent.title.trim() || newEvent.title.trim().length < 3) {
      setFormError('Event title must be at least 3 characters.');
      return;
    }
    if (!newEvent.venue_id) {
      setFormError('Please select a verified Karnataka venue.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      await api.createEvent({
        title: newEvent.title.trim(),
        description: newEvent.description.trim(),
        category: newEvent.category,
        venue_id: Number(newEvent.venue_id),
        event_date: newEvent.event_date,
        start_hour: Number(newEvent.start_hour),
        duration_hours: Number(newEvent.duration_hours),
        data_source: 'manual_observation',
      });
      setModalOpen(false);
      setNewEvent((prev) => ({ ...prev, title: '', description: '' }));
      setOffset(0);
      await fetchEvents();
    } catch (err) {
      setFormError(err.message || 'Failed to create event.');
    } finally {
      setSubmitting(false);
    }
  };

  const hasActiveFilters =
    filters.search ||
    filters.district_id ||
    filters.city_id ||
    filters.category ||
    filters.crowd_level ||
    filters.date_from ||
    filters.date_to ||
    filters.sort_by !== 'date_asc';

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Karnataka Event Explorer"
        subtitle="Search upcoming and historical events across all 31 districts with live ML crowd forecasts."
        badge={`${total} Events`}
        action={
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-electric-500 hover:from-violet-500 hover:to-electric-400 text-white text-xs font-semibold shadow-glow-purple transition"
          >
            <Plus className="w-4 h-4" />
            Add Event (Auto-Predict)
          </button>
        }
      />

      {/* Filter Bar */}
      <GlassCard className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Search */}
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => updateFilter('search', e.target.value)}
              placeholder="Search events, venues, cities, districts..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-navy-950/80 border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-electric-400"
            />
          </div>

          {/* District */}
          <select
            value={filters.district_id}
            onChange={(e) => updateFilter('district_id', e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-navy-950/80 border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-electric-400"
          >
            <option value="">All 31 Districts</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          {/* City (Cascading) */}
          <select
            value={filters.city_id}
            onChange={(e) => updateFilter('city_id', e.target.value)}
            disabled={!filters.district_id}
            className="px-3.5 py-2.5 rounded-xl bg-navy-950/80 border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-electric-400 disabled:opacity-50"
          >
            <option value="">
              {filters.district_id ? 'All Cities in District' : 'Select District First'}
            </option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          {/* Category */}
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Category</label>
            <select
              value={filters.category}
              onChange={(e) => updateFilter('category', e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-navy-950/80 border border-slate-700/80 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            >
              <option value="">All Categories</option>
              {EVENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Crowd Level */}
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Crowd Level</label>
            <select
              value={filters.crowd_level}
              onChange={(e) => updateFilter('crowd_level', e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-navy-950/80 border border-slate-700/80 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            >
              <option value="">All Levels</option>
              {CROWD_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          {/* Date From */}
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Date From</label>
            <input
              type="date"
              value={filters.date_from}
              onChange={(e) => updateFilter('date_from', e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-navy-950/80 border border-slate-700/80 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            />
          </div>

          {/* Date To */}
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Date To</label>
            <input
              type="date"
              value={filters.date_to}
              onChange={(e) => updateFilter('date_to', e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-navy-950/80 border border-slate-700/80 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            />
          </div>

          {/* Sort */}
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Sort By</label>
            <select
              value={filters.sort_by}
              onChange={(e) => updateFilter('sort_by', e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-navy-950/80 border border-slate-700/80 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            >
              <option value="date_asc">Date (Earliest First)</option>
              <option value="date_desc">Date (Latest First)</option>
              <option value="crowd_desc">Crowd % (Highest)</option>
              <option value="attendance_desc">Attendance (Highest)</option>
            </select>
          </div>

          {/* Clear Filters */}
          <div>
            <button
              type="button"
              onClick={clearFilters}
              disabled={!hasActiveFilters}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 text-xs font-semibold text-slate-200 transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <FilterX className="w-3.5 h-3.5 text-electric-400" />
              Clear Filters
            </button>
          </div>
        </div>
      </GlassCard>

      {/* Content */}
      {error && <ErrorState message={error} onRetry={fetchEvents} />}

      {loading ? (
        <CardSkeleton count={6} />
      ) : events.length === 0 ? (
        <GlassCard className="text-center py-12 space-y-3">
          <p className="text-base font-semibold text-slate-200">No events match your filters</p>
          <p className="text-xs text-slate-400">
            Try clearing some filters or add a new Karnataka event to run an instant ML prediction.
          </p>
          <div className="pt-2 flex justify-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition"
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition"
            >
              + Add Event
            </button>
          </div>
        </GlassCard>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {events.map((ev, idx) => {
              const effectiveAttendance = ev.actual_attendance ?? ev.predicted_attendance ?? 0;
              const pct =
                ev.crowd_percentage ??
                (ev.venue_capacity ? (effectiveAttendance / ev.venue_capacity) * 100 : 0);
              const dynamicLevel = classifyPercentage(pct);
              const barColor = getLevelColor(dynamicLevel);
              const barWidth = Math.min(100, Math.max(4, Number(pct) || 0));
              const sourceMeta = DATA_SOURCE_META[ev.data_source] || DATA_SOURCE_META.synthetic_demo;

              return (
                <GlassCard key={ev.id} hover delay={Math.min(idx * 0.03, 0.25)} className="flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-violet-500/15 text-violet-300 border border-violet-500/25">
                        {ev.category}
                      </span>
                      <CrowdBadge level={dynamicLevel} percentage={pct} />
                    </div>

                    <div>
                      <Link
                        to={`/events/${ev.id}`}
                        className="text-base font-display font-bold text-white hover:text-electric-400 transition line-clamp-2"
                      >
                        {ev.title}
                      </Link>
                      {ev.description && (
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">{ev.description}</p>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-300">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-electric-400 shrink-0" />
                        <span className="truncate">
                          {ev.venue_name} • {ev.city_name}, {ev.district_name}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-violet-400" />
                          {formatDate(ev.event_date)}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-sky-400" />
                          {formatShortHour(ev.start_hour)} ({ev.duration_hours}h)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-slate-400 inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {ev.actual_attendance !== null && ev.actual_attendance !== undefined
                            ? 'Observed Attendance'
                            : 'Predicted Crowd'}
                        </span>
                        <span className="font-semibold text-white">
                          {formatNumber(effectiveAttendance)} / {formatNumber(ev.venue_capacity)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-navy-950/90 overflow-hidden border border-slate-800">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${barWidth}%`, backgroundColor: barColor }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${sourceMeta.badgeClass}`}>
                        {sourceMeta.label}
                      </span>
                      <Link
                        to={`/events/${ev.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-electric-400 hover:text-electric-300 transition"
                      >
                        Details & Log
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </GlassCard>
              );
            })}
          </div>

          {/* Pagination */}
          {total > PAGE_SIZE && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-slate-400">
                Showing {offset + 1}–{Math.min(offset + events.length, total)} of {total} events
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={offset === 0}
                  onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <span className="text-xs text-slate-300 px-2">
                  Page {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={offset + PAGE_SIZE >= total}
                  onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Add Event Modal */}
      <AnimatePresence>
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setModalOpen(false)}
              className="absolute inset-0 bg-navy-950/80 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              className="relative z-10 w-full max-w-xl glass-card rounded-2xl border border-slate-700/70 shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-navy-900/70">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-5 h-5 text-electric-400" />
                  <div>
                    <h2 className="text-base font-display font-bold text-white">Add New Karnataka Event</h2>
                    <p className="text-[11px] text-slate-400">
                      Automatically runs ML crowd prediction upon creation
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateEvent} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Event Title *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={newEvent.title}
                    onChange={(e) => setNewEvent((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g., Bengaluru Tech & Music Fest"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={newEvent.description}
                    onChange={(e) => setNewEvent((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Optional event highlights..."
                    className="w-full px-3.5 py-2 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Category *</label>
                    <select
                      value={newEvent.category}
                      onChange={(e) => setNewEvent((p) => ({ ...p, category: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                    >
                      {EVENT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">District *</label>
                    <select
                      value={newEvent.district_id}
                      onChange={(e) =>
                        setNewEvent((p) => ({ ...p, district_id: e.target.value, city_id: '', venue_id: '' }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                    >
                      <option value="">Select District</option>
                      {districts.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">City *</label>
                    <select
                      value={newEvent.city_id}
                      onChange={(e) => setNewEvent((p) => ({ ...p, city_id: e.target.value, venue_id: '' }))}
                      className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                    >
                      <option value="">Select City</option>
                      {modalCities.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Venue *</label>
                    <select
                      value={newEvent.venue_id}
                      onChange={(e) => setNewEvent((p) => ({ ...p, venue_id: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                    >
                      <option value="">Select Venue</option>
                      {modalVenues.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} (Cap: {formatNumber(v.capacity)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Event Date *</label>
                    <input
                      type="date"
                      required
                      value={newEvent.event_date}
                      onChange={(e) => setNewEvent((p) => ({ ...p, event_date: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Start Hour (0–23)</label>
                    <select
                      value={newEvent.start_hour}
                      onChange={(e) => setNewEvent((p) => ({ ...p, start_hour: Number(e.target.value) }))}
                      className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                    >
                      {Array.from({ length: 24 }).map((_, h) => (
                        <option key={h} value={h}>
                          {formatShortHour(h)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Duration (hrs)</label>
                    <input
                      type="number"
                      min="0.5"
                      max="24"
                      step="0.5"
                      value={newEvent.duration_hours}
                      onChange={(e) => setNewEvent((p) => ({ ...p, duration_hours: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                    />
                  </div>
                </div>

                {formError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
                    {formError}
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-slate-800 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-electric-500 hover:from-violet-500 hover:to-electric-400 text-white text-xs font-semibold transition disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {submitting ? 'Predicting & Creating...' : 'Create & Predict Crowd'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
