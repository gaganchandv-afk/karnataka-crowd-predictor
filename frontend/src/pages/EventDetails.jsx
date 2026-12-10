import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  Users,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  TrendingUp,
  Info,
  Send,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { api } from '../api/client';
import { GlassCard } from '../components/GlassCard';
import { CrowdBadge } from '../components/CrowdBadge';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { MiniMap } from '../components/MiniMap';
import { CardSkeleton, PanelSkeleton } from '../components/SkeletonLoader';
import { ErrorState } from '../components/ErrorState';
import { useThresholds } from '../context/ThresholdContext';
import {
  DATA_SOURCE_META,
  formatDate,
  formatHour,
  formatNumber,
  formatShortHour,
} from '../utils/constants';

export default function EventDetails() {
  const { id } = useParams();
  const { classifyPercentage, getLevelColor } = useThresholds();

  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Log Observation form state
  const [actualCount, setActualCount] = useState('');
  const [notes, setNotes] = useState('');
  const [savingObs, setSavingObs] = useState(false);
  const [obsSuccess, setObsSuccess] = useState('');
  const [obsError, setObsError] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getEventDetail(id);
      setEvent(data);
      if (data?.actual_attendance !== null && data?.actual_attendance !== undefined) {
        setActualCount(String(data.actual_attendance));
      } else if (data?.predicted_attendance) {
        setActualCount(String(data.predicted_attendance));
      }
    } catch (err) {
      setError(err.message || 'Unable to fetch event details.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleObservationSubmit = async (e) => {
    e.preventDefault();
    const numeric = Number(actualCount);
    if (Number.isNaN(numeric) || numeric < 0) {
      setObsError('Please enter a valid non-negative attendance count.');
      return;
    }

    setSavingObs(true);
    setObsError('');
    setObsSuccess('');
    try {
      await api.addEventObservation(id, {
        actual_attendance: Math.round(numeric),
        notes: notes.trim() || undefined,
      });
      setObsSuccess('Observed attendance logged as manual_observation and event updated.');
      setNotes('');
      await loadDetail();
    } catch (err) {
      setObsError(err.message || 'Failed to log observation.');
    } finally {
      setSavingObs(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <CardSkeleton count={4} />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <PanelSkeleton />
          <PanelSkeleton />
        </div>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="space-y-4">
        <Link
          to="/events"
          className="inline-flex items-center gap-2 text-xs font-semibold text-electric-400 hover:text-electric-300"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Event Explorer
        </Link>
        <ErrorState title="Event not found or unavailable" message={error} onRetry={loadDetail} />
      </div>
    );
  }

  const effectiveAttendance = event.actual_attendance ?? event.predicted_attendance ?? 0;
  const pct =
    event.crowd_percentage ??
    (event.venue_capacity ? (effectiveAttendance / event.venue_capacity) * 100 : 0);
  const dynamicLevel = classifyPercentage(pct);
  const levelColor = getLevelColor(dynamicLevel);
  const sourceMeta = DATA_SOURCE_META[event.data_source] || DATA_SOURCE_META.synthetic_demo;

  return (
    <div className="space-y-6">
      {/* Back link & Header */}
      <div className="space-y-3">
        <Link
          to="/events"
          className="inline-flex items-center gap-2 text-xs font-semibold text-electric-400 hover:text-electric-300 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Event Explorer
        </Link>

        <GlassCard className="border-violet-500/20">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-violet-500/20 text-violet-300 border border-violet-500/30">
                  {event.category}
                </span>
                <CrowdBadge level={dynamicLevel} percentage={pct} />
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${sourceMeta.badgeClass}`}>
                  {sourceMeta.label}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-display font-bold text-white">
                {event.title}
              </h1>
              {event.description && (
                <p className="text-sm text-slate-300 max-w-3xl">{event.description}</p>
              )}
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-electric-400" />
                  {event.venue_name} • {event.city_name}, {event.district_name}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-violet-400" />
                  {formatDate(event.event_date)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-sky-400" />
                  {formatHour(event.start_hour)} • {event.duration_hours} hrs
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <Link
                to="/predict"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition"
              >
                <Sparkles className="w-4 h-4 text-electric-400" />
                Simulate Scenario
              </Link>
            </div>
          </div>
        </GlassCard>
      </div>

      {/* Data Sufficiency Banner */}
      {event.data_sufficiency?.is_limited_real_data && (
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Data Sufficiency Notice:</span>{' '}
            {event.data_sufficiency.warning_message}
          </div>
        </div>
      )}

      {/* Attendance KPIs + MiniMap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <GlassCard>
              <p className="text-xs text-slate-400">Predicted Attendance</p>
              <div className="text-2xl font-display font-bold text-white mt-1">
                <AnimatedCounter value={event.predicted_attendance || 0} />
              </div>
              {event.uncertainty_low !== null && event.uncertainty_high !== null && (
                <p className="text-[11px] text-slate-400 mt-1">
                  80% Interval: {formatNumber(event.uncertainty_low)} – {formatNumber(event.uncertainty_high)}
                </p>
              )}
            </GlassCard>

            <GlassCard>
              <p className="text-xs text-slate-400">Venue Capacity</p>
              <div className="text-2xl font-display font-bold text-electric-400 mt-1">
                <AnimatedCounter value={event.venue_capacity || 0} />
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Fill Ratio: {Number(pct).toFixed(1)}%
              </p>
            </GlassCard>

            <GlassCard>
              <p className="text-xs text-slate-400">Actual Observed</p>
              <div className="text-2xl font-display font-bold text-emerald-300 mt-1">
                {event.actual_attendance !== null && event.actual_attendance !== undefined ? (
                  <AnimatedCounter value={event.actual_attendance} />
                ) : (
                  <span className="text-base text-slate-500">Not logged yet</span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                {event.actual_attendance !== null && event.actual_attendance !== undefined && event.predicted_attendance
                  ? `Diff vs ML: ${event.actual_attendance - event.predicted_attendance >= 0 ? '+' : ''}${formatNumber(
                      event.actual_attendance - event.predicted_attendance
                    )}`
                  : 'Log below after event'}
              </p>
            </GlassCard>
          </div>

          {/* Capacity Bar & Peak / Low-Crowd Recommendations */}
          <GlassCard className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-electric-400" />
                  Capacity Utilization
                </span>
                <span className="font-bold text-white">{Number(pct).toFixed(1)}%</span>
              </div>
              <div className="h-3 rounded-full bg-navy-950 border border-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${Math.min(100, Math.max(4, Number(pct) || 0))}%`,
                    backgroundColor: levelColor,
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
              <div>
                <p className="text-xs font-semibold text-amber-300 mb-2 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  Peak Crowd Hours
                </p>
                <div className="flex flex-wrap gap-2">
                  {(event.peak_hours || []).map((hr) => (
                    <span
                      key={hr}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30"
                    >
                      {hr}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-emerald-300 mb-2 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5" />
                  Less Crowded Windows
                </p>
                <div className="flex flex-wrap gap-2">
                  {(event.less_crowded_recommendations || []).map((hr) => (
                    <span
                      key={hr}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    >
                      {hr}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </GlassCard>

          {/* Log Observed Attendance Form */}
          <GlassCard className="border-electric-500/20">
            <h2 className="text-base font-display font-bold text-white mb-1">
              Log Observed Attendance
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Record real field attendance for this event. Updates the event and appends a{' '}
              <code className="text-sky-300">manual_observation</code> row for future ML retraining.
            </p>

            <form onSubmit={handleObservationSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-4">
                <label className="block text-[11px] text-slate-400 mb-1">Actual Headcount *</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={actualCount}
                  onChange={(e) => setActualCount(e.target.value)}
                  placeholder="e.g., 4200"
                  className="w-full px-3 py-2 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="block text-[11px] text-slate-400 mb-1">Observation Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Heavy evening turnout, rain cleared"
                  className="w-full px-3 py-2 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                />
              </div>

              <div className="sm:col-span-3 flex items-end">
                <button
                  type="submit"
                  disabled={savingObs}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-electric-500 hover:from-emerald-500 hover:to-electric-400 text-white text-xs font-semibold transition disabled:opacity-50 h-[38px]"
                >
                  <Send className="w-3.5 h-3.5" />
                  {savingObs ? 'Saving...' : 'Log Count'}
                </button>
              </div>
            </form>

            {obsError && (
              <p className="mt-3 text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl px-3 py-2">
                {obsError}
              </p>
            )}
            {obsSuccess && (
              <p className="mt-3 text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-xl px-3 py-2 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {obsSuccess}
              </p>
            )}
          </GlassCard>
        </div>

        {/* Venue Map */}
        <div className="lg:col-span-5 space-y-4">
          <GlassCard className="space-y-3 h-full flex flex-col">
            <div>
              <h2 className="text-base font-display font-bold text-white">Venue Location Map</h2>
              <p className="text-xs text-slate-400">
                {event.venue_name} • {event.city_name}, {event.district_name} (OpenStreetMap)
              </p>
            </div>
            <div className="flex-1 min-h-[280px]">
              <MiniMap
                latitude={event.latitude}
                longitude={event.longitude}
                zoom={13}
                title={event.venue_name}
                subtitle={`${event.city_name}, ${event.district_name}`}
                crowdLevel={dynamicLevel}
                crowdPercentage={pct}
                predictedAttendance={effectiveAttendance}
                capacity={event.venue_capacity}
                heightClass="h-80 lg:h-full min-h-[280px]"
              />
            </div>
            <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1">
              <span>
                Coords: {Number(event.latitude).toFixed(4)}° N, {Number(event.longitude).toFixed(4)}° E
              </span>
              <Link to="/map" className="text-electric-400 hover:text-electric-300 font-semibold">
                Open Full Karnataka Map →
              </Link>
            </div>
          </GlassCard>
        </div>
      </div>

      {/* 24-Hour ML Crowd Profile */}
      <GlassCard>
        <div className="mb-4">
          <h2 className="text-base font-display font-bold text-white">
            24-Hour ML Crowd Intensity Profile
          </h2>
          <p className="text-xs text-slate-400">
            Predicted attendance across each hour of the event date at {event.venue_name}
          </p>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={event.hourly_profile || []} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="eventHourlyGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.5} />
                  <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="label" stroke="#94a3b8" tick={{ fontSize: 11 }} interval={2} />
              <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: 'rgba(56,189,248,0.3)',
                  borderRadius: '12px',
                  fontSize: '12px',
                  color: '#f8fafc',
                }}
                formatter={(val, name) =>
                  name === 'estimated_attendance'
                    ? [`${formatNumber(val)} attendees`, 'Estimated Attendance']
                    : [`${val}%`, 'Capacity %']
                }
              />
              <Area
                type="monotone"
                dataKey="estimated_attendance"
                stroke="#38bdf8"
                strokeWidth={2.5}
                fill="url(#eventHourlyGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </GlassCard>

      {/* Venue History & Nearby Events */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <GlassCard className="space-y-4">
          <h2 className="text-base font-display font-bold text-white">
            Venue Historical Attendance Records
          </h2>
          {(event.venue_history || []).length === 0 ? (
            <p className="text-xs text-slate-400">No historical records logged for this venue yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-2 pr-3">Date</th>
                    <th className="pb-2 pr-3">Category</th>
                    <th className="pb-2 pr-3">Attendance</th>
                    <th className="pb-2">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {event.venue_history.map((h) => {
                    const meta = DATA_SOURCE_META[h.data_source] || DATA_SOURCE_META.synthetic_demo;
                    return (
                      <tr key={h.id} className="text-slate-200">
                        <td className="py-2.5 pr-3 whitespace-nowrap">{formatDate(h.event_date)}</td>
                        <td className="py-2.5 pr-3">
                          <div>{h.event_category}</div>
                          <div className="text-[10px] text-slate-400">
                            {formatShortHour(h.time_of_day)} • {h.event_duration_hours}h
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 font-semibold">
                          {formatNumber(h.actual_attendance)}{' '}
                          <span className="text-slate-400 font-normal">({Number(h.crowd_percentage).toFixed(1)}%)</span>
                        </td>
                        <td className="py-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] border ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </GlassCard>

        <GlassCard className="space-y-4">
          <h2 className="text-base font-display font-bold text-white">
            Nearby & Related Karnataka Events
          </h2>
          {(event.nearby_events || []).length === 0 ? (
            <p className="text-xs text-slate-400">No nearby events found.</p>
          ) : (
            <div className="space-y-3">
              {event.nearby_events.map((ne) => (
                <Link
                  key={ne.id}
                  to={`/events/${ne.id}`}
                  className="block p-3.5 rounded-xl bg-navy-950/70 hover:bg-navy-900 border border-slate-800/80 hover:border-electric-400/40 transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{ne.title}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {ne.venue_name} • {ne.city_name}, {ne.district_name} • {formatDate(ne.event_date)}
                      </div>
                    </div>
                    <CrowdBadge percentage={ne.crowd_percentage} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
