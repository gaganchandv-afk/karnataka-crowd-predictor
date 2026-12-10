import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Clock,
  Flame,
  Sparkles,
  Filter,
  RotateCcw,
  CalendarDays,
  Layers,
} from 'lucide-react';
import { api } from '../api/client';
import { useThresholds } from '../context/ThresholdContext';
import { GlassCard } from '../components/GlassCard';
import { PageHeader } from '../components/PageHeader';
import { CrowdBadge } from '../components/CrowdBadge';
import { CardSkeleton, PanelSkeleton, TableSkeleton } from '../components/SkeletonLoader';
import { ErrorState } from '../components/ErrorState';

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

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

function formatHour(h) {
  return `${String(h).padStart(2, '0')}:00`;
}

function formatHourWindow(h) {
  const next = (Number(h) + 1) % 24;
  return `${formatHour(h)} – ${formatHour(next)}`;
}

function getHeatColor(pct) {
  const val = Number(pct) || 0;
  if (val <= 0) return { bg: 'rgba(30, 41, 59, 0.45)', border: 'rgba(51, 65, 85, 0.4)' };
  if (val <= 25) return { bg: 'rgba(16, 185, 129, 0.35)', border: 'rgba(16, 185, 129, 0.5)' };
  if (val <= 50) return { bg: 'rgba(56, 189, 248, 0.38)', border: 'rgba(56, 189, 248, 0.55)' };
  if (val <= 75) return { bg: 'rgba(245, 158, 11, 0.48)', border: 'rgba(245, 158, 11, 0.65)' };
  if (val <= 100) return { bg: 'rgba(249, 115, 22, 0.62)', border: 'rgba(249, 115, 22, 0.78)' };
  return { bg: 'rgba(239, 68, 68, 0.78)', border: 'rgba(239, 68, 68, 0.92)' };
}

function DarkTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-xl bg-slate-900/95 border border-slate-700/80 px-3 py-2 shadow-xl text-xs">
      <p className="font-semibold text-white mb-1">{label}</p>
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 text-slate-300">
          <span className="flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: entry.color || '#38bdf8' }}
            />
            {entry.name}:
          </span>
          <span className="font-semibold text-white">
            {entry.name.includes('%')
              ? `${Number(entry.value).toFixed(1)}%`
              : Math.round(Number(entry.value)).toLocaleString('en-IN')}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function PeakHourAnalysis() {
  const { classifyPercentage } = useThresholds();

  const [cities, setCities] = useState([]);
  const [venues, setVenues] = useState([]);

  const [cityId, setCityId] = useState('');
  const [venueId, setVenueId] = useState('');
  const [category, setCategory] = useState('');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hoveredCell, setHoveredCell] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.getCities(), api.getVenues()])
      .then(([cRes, vRes]) => {
        if (!active) return;
        const cList = Array.isArray(cRes) ? cRes : cRes?.cities || cRes?.items || [];
        const vList = Array.isArray(vRes) ? vRes : vRes?.venues || vRes?.items || [];
        setCities(cList);
        setVenues(vList);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const filteredVenues = useMemo(() => {
    if (!cityId) return venues;
    return venues.filter((v) => String(v.city_id) === String(cityId));
  }, [venues, cityId]);

  const fetchPeakHours = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getPeakHoursAnalytics({
        city_id: cityId || undefined,
        venue_id: venueId || undefined,
        category: category || undefined,
      });
      setData(res || {});
    } catch (err) {
      setError(err.message || 'Failed to load peak-hour congestion analytics.');
    } finally {
      setLoading(false);
    }
  }, [cityId, venueId, category]);

  useEffect(() => {
    fetchPeakHours();
  }, [fetchPeakHours]);

  // Normalize 24-hour curve
  const hourlyCurve = useMemo(() => {
    const raw = data?.hourly_curve || data?.hourly_profile || data?.by_hour || [];
    const byHour = new Map();
    if (Array.isArray(raw)) {
      raw.forEach((item) => {
        const h = Number(item.hour ?? item.time_of_day);
        if (!Number.isNaN(h)) {
          byHour.set(h, item);
        }
      });
    }
    return HOURS.map((h) => {
      const item = byHour.get(h) || {};
      const pct = Number(item.avg_crowd_percentage ?? item.crowd_percentage ?? 0);
      return {
        hour: h,
        label: item.label || formatHour(h),
        avg_crowd_percentage: Number(pct.toFixed(1)),
        avg_attendance: Math.round(Number(item.avg_attendance ?? item.estimated_attendance ?? 0)),
        count: Number(item.count ?? 0),
        crowd_level: item.crowd_level || classifyPercentage(pct),
      };
    });
  }, [data, classifyPercentage]);

  // Top 3 Peak & Top 3 Recommended Low-Crowd Windows
  const { peakWindows, lowCrowdWindows } = useMemo(() => {
    const rawPeak = data?.peak_windows || data?.top_peak_windows;
    const rawLow = data?.recommended_windows || data?.low_crowd_windows || data?.off_peak_windows;

    const normalizeWindow = (w) => {
      const h = Number(w.hour ?? 0);
      const pct = Number(w.avg_crowd_percentage ?? w.crowd_percentage ?? 0);
      return {
        hour: h,
        window: w.window || w.label || formatHourWindow(h),
        avg_crowd_percentage: pct,
        avg_attendance: Math.round(Number(w.avg_attendance ?? 0)),
        crowd_level: w.crowd_level || classifyPercentage(pct),
      };
    };

    if (Array.isArray(rawPeak) && rawPeak.length > 0 && Array.isArray(rawLow) && rawLow.length > 0) {
      return {
        peakWindows: rawPeak.slice(0, 3).map(normalizeWindow),
        lowCrowdWindows: rawLow.slice(0, 3).map(normalizeWindow),
      };
    }

    const activeHours = hourlyCurve.filter((h) => h.avg_crowd_percentage > 0 || h.count > 0);
    const pool = activeHours.length >= 6 ? activeHours : hourlyCurve;
    const sortedDesc = [...pool].sort((a, b) => b.avg_crowd_percentage - a.avg_crowd_percentage);
    const sortedAsc = [...pool].sort((a, b) => a.avg_crowd_percentage - b.avg_crowd_percentage);

    return {
      peakWindows: sortedDesc.slice(0, 3).map(normalizeWindow),
      lowCrowdWindows: sortedAsc.slice(0, 3).map(normalizeWindow),
    };
  }, [data, hourlyCurve, classifyPercentage]);

  // Normalize 7-day x 24-hour heatmap
  const heatmapMatrix = useMemo(() => {
    const raw = data?.heatmap || data?.day_hour_heatmap || data?.heatmap_matrix || [];
    const grid = DAYS.map((dayName, dayIdx) =>
      HOURS.map((hour) => ({
        dayIdx,
        dayName,
        hour,
        avg_crowd_percentage: 0,
        count: 0,
      }))
    );

    if (Array.isArray(raw)) {
      raw.forEach((item) => {
        if (Array.isArray(item.hours)) {
          const dIdx = Number(item.day_of_week ?? DAYS.indexOf(item.day_name || item.day));
          if (dIdx >= 0 && dIdx < 7) {
            item.hours.forEach((hObj, hIdx) => {
              const hr = Number(hObj.hour ?? hIdx);
              if (hr >= 0 && hr < 24) {
                grid[dIdx][hr] = {
                  dayIdx: dIdx,
                  dayName: DAYS[dIdx],
                  hour: hr,
                  avg_crowd_percentage: Number(
                    hObj.avg_crowd_percentage ?? hObj.crowd_percentage ?? 0
                  ),
                  count: Number(hObj.count ?? 0),
                };
              }
            });
          }
        } else {
          const dIdx =
            item.day_of_week !== undefined
              ? Number(item.day_of_week)
              : DAYS.findIndex(
                  (d) =>
                    d.toLowerCase() === String(item.day_name || item.day || '').slice(0, 3).toLowerCase()
                );
          const hr = Number(item.hour ?? item.time_of_day);
          if (dIdx >= 0 && dIdx < 7 && hr >= 0 && hr < 24) {
            grid[dIdx][hr] = {
              dayIdx: dIdx,
              dayName: DAYS[dIdx],
              hour: hr,
              avg_crowd_percentage: Number(
                item.avg_crowd_percentage ?? item.crowd_percentage ?? 0
              ),
              count: Number(item.count ?? 0),
            };
          }
        }
      });
    } else if (raw && typeof raw === 'object') {
      Object.entries(raw).forEach(([dayKey, hoursObj]) => {
        const dIdx = Number.isNaN(Number(dayKey))
          ? DAYS.findIndex((d) => d.toLowerCase() === dayKey.slice(0, 3).toLowerCase())
          : Number(dayKey);
        if (dIdx >= 0 && dIdx < 7 && hoursObj) {
          Object.entries(hoursObj).forEach(([hKey, val]) => {
            const hr = Number(hKey);
            if (hr >= 0 && hr < 24) {
              const pct = typeof val === 'object' ? val.avg_crowd_percentage ?? val.pct ?? 0 : val;
              const cnt = typeof val === 'object' ? val.count ?? 0 : 0;
              grid[dIdx][hr] = {
                dayIdx: dIdx,
                dayName: DAYS[dIdx],
                hour: hr,
                avg_crowd_percentage: Number(pct),
                count: Number(cnt),
              };
            }
          });
        }
      });
    }

    return grid;
  }, [data]);

  const categoryPeaks = useMemo(() => {
    const raw =
      data?.category_peaks || data?.by_category || data?.category_comparison || [];
    if (!Array.isArray(raw)) return [];
    return raw.map((item) => {
      const peakH = item.peak_hour !== undefined ? Number(item.peak_hour) : null;
      const lowH = item.low_hour !== undefined ? Number(item.low_hour) : null;
      const peakPct = Number(
        item.peak_crowd_percentage ?? item.avg_crowd_percentage ?? item.crowd_percentage ?? 0
      );
      return {
        category: item.category || item.event_category || 'Other',
        peak_window:
          item.peak_window ||
          item.peak_label ||
          (peakH !== null ? formatHourWindow(peakH) : '—'),
        low_window:
          item.low_window ||
          item.off_peak_window ||
          (lowH !== null ? formatHourWindow(lowH) : '—'),
        avg_crowd_percentage: peakPct,
        avg_attendance: Math.round(Number(item.avg_attendance ?? 0)),
        crowd_level: item.crowd_level || classifyPercentage(peakPct),
      };
    });
  }, [data, classifyPercentage]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Peak Hour & Congestion Analysis"
        subtitle="Identify high-density congestion windows and optimal low-crowd arrival slots across 24-hour and 7-day profiles."
        badge="Temporal Intelligence"
      />

      {/* Filter Bar */}
      <GlassCard className="p-4" delay={0.04}>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Filter className="w-4 h-4 text-electric-400" />
            Temporal Scope Filters
          </div>
          <button
            type="button"
            onClick={() => {
              setCityId('');
              setVenueId('');
              setCategory('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-xs font-medium text-slate-300 border border-slate-700/60 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">City / Town</label>
            <select
              value={cityId}
              onChange={(e) => {
                setCityId(e.target.value);
                setVenueId('');
              }}
              className="w-full px-3 py-2 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            >
              <option value="">All Cities in Karnataka</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.district_name ? ` (${c.district_name})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Venue</label>
            <select
              value={venueId}
              onChange={(e) => setVenueId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            >
              <option value="">All Venues ({filteredVenues.length})</option>
              {filteredVenues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} — {v.city_name}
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
              <option value="">All Event Categories</option>
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      </GlassCard>

      {error && <ErrorState title="Peak Hour Data Error" message={error} onRetry={fetchPeakHours} />}

      {/* Top 3 Peak vs Top 3 Recommended Low-Crowd Windows */}
      {loading ? (
        <CardSkeleton count={3} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <GlassCard className="border border-rose-500/20" delay={0.08}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-rose-500/15 text-rose-400">
                  <Flame className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-display font-bold text-sm text-white">
                    Top 3 Peak Congestion Windows
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Highest crowd density — deploy extra marshals &amp; entry gates
                  </p>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {peakWindows.map((win, idx) => (
                <div
                  key={win.window + idx}
                  className="p-3.5 rounded-xl bg-navy-900/80 border border-rose-500/25 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
                      Peak #{idx + 1}
                    </span>
                    <Clock className="w-3.5 h-3.5 text-rose-400" />
                  </div>
                  <p className="text-sm font-display font-bold text-white">{win.window}</p>
                  <div className="space-y-1.5">
                    <CrowdBadge level={win.crowd_level} percentage={win.avg_crowd_percentage} />
                    <p className="text-[11px] text-slate-400">
                      Avg: {win.avg_attendance.toLocaleString('en-IN')} pax
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>

          <GlassCard className="border border-emerald-500/20" delay={0.12}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-display font-bold text-sm text-white">
                    Top 3 Recommended Low-Crowd Windows
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Optimal arrival slots for visitors seeking shorter queues
                  </p>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {lowCrowdWindows.map((win, idx) => (
                <div
                  key={win.window + idx}
                  className="p-3.5 rounded-xl bg-navy-900/80 border border-emerald-500/25 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      Best #{idx + 1}
                    </span>
                    <Clock className="w-3.5 h-3.5 text-emerald-400" />
                  </div>
                  <p className="text-sm font-display font-bold text-white">{win.window}</p>
                  <div className="space-y-1.5">
                    <CrowdBadge level={win.crowd_level} percentage={win.avg_crowd_percentage} />
                    <p className="text-[11px] text-slate-400">
                      Avg: {win.avg_attendance.toLocaleString('en-IN')} pax
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      )}

      {/* 24-Hour Crowd Curve */}
      {loading ? (
        <PanelSkeleton height="h-80" />
      ) : (
        <GlassCard delay={0.16}>
          <div className="mb-4">
            <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-electric-400" />
              24-Hour Crowd Intensity Curve (00:00 – 23:00)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Hourly capacity utilization (%) overlaid with mean expected attendance
            </p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={hourlyCurve} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="hourlyCurveGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.5} />
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} interval={1} />
                <YAxis yAxisId="left" stroke="#a78bfa" fontSize={11} unit="%" />
                <YAxis yAxisId="right" orientation="right" stroke="#38bdf8" fontSize={11} />
                <Tooltip content={<DarkTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  yAxisId="right"
                  dataKey="avg_attendance"
                  name="Avg Attendance"
                  fill="rgba(56, 189, 248, 0.35)"
                  stroke="#38bdf8"
                  radius={[4, 4, 0, 0]}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="avg_crowd_percentage"
                  name="Avg Crowd %"
                  stroke="#a78bfa"
                  strokeWidth={2.5}
                  fill="url(#hourlyCurveGrad)"
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      )}

      {/* Interactive 7-Day x 24-Hour Congestion Heatmap */}
      {loading ? (
        <PanelSkeleton height="h-80" />
      ) : (
        <GlassCard delay={0.2}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-amber-400" />
                7-Day × 24-Hour Congestion Heatmap
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Hover or tap any cell to inspect day-of-week &amp; hourly crowd saturation
              </p>
            </div>
            <div className="min-h-[28px] flex items-center">
              {hoveredCell ? (
                <div className="px-3 py-1.5 rounded-xl bg-navy-900 border border-electric-400/40 text-xs flex items-center gap-2.5">
                  <span className="font-semibold text-white">
                    {hoveredCell.dayName} · {formatHourWindow(hoveredCell.hour)}
                  </span>
                  <CrowdBadge
                    level={classifyPercentage(hoveredCell.avg_crowd_percentage)}
                    percentage={hoveredCell.avg_crowd_percentage}
                    showDot={false}
                  />
                  {hoveredCell.count > 0 && (
                    <span className="text-slate-400 text-[11px]">
                      ({hoveredCell.count} records)
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs text-slate-400 italic">
                  Hover over a cell for exact metrics
                </span>
              )}
            </div>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="min-w-[720px] space-y-1.5">
              {/* Hour header row */}
              <div className="grid grid-cols-[54px_repeat(24,minmax(0,1fr))] gap-1 text-[10px] text-slate-400 font-medium">
                <div />
                {HOURS.map((h) => (
                  <div key={h} className="text-center">
                    {String(h).padStart(2, '0')}
                  </div>
                ))}
              </div>

              {/* Day rows */}
              {heatmapMatrix.map((row, dIdx) => (
                <div
                  key={DAYS[dIdx]}
                  className="grid grid-cols-[54px_repeat(24,minmax(0,1fr))] gap-1 items-center"
                >
                  <div className="text-xs font-semibold text-slate-300 pr-2">{DAYS[dIdx]}</div>
                  {row.map((cell) => {
                    const palette = getHeatColor(cell.avg_crowd_percentage);
                    const isActive =
                      hoveredCell &&
                      hoveredCell.dayIdx === cell.dayIdx &&
                      hoveredCell.hour === cell.hour;
                    return (
                      <button
                        key={`${cell.dayIdx}-${cell.hour}`}
                        type="button"
                        onMouseEnter={() => setHoveredCell(cell)}
                        onFocus={() => setHoveredCell(cell)}
                        onMouseLeave={() => setHoveredCell(null)}
                        title={`${cell.dayName} ${formatHourWindow(cell.hour)}: ${cell.avg_crowd_percentage.toFixed(1)}%`}
                        style={{
                          backgroundColor: palette.bg,
                          borderColor: isActive ? '#ffffff' : palette.border,
                        }}
                        className={`h-7 rounded-md border text-[9px] font-semibold text-white/90 transition-transform ${
                          isActive ? 'scale-110 z-10 shadow-lg' : 'hover:scale-105'
                        }`}
                      >
                        {cell.avg_crowd_percentage > 0
                          ? Math.round(cell.avg_crowd_percentage)
                          : ''}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Heatmap Legend */}
          <div className="flex items-center justify-end gap-3 flex-wrap mt-4 pt-3 border-t border-slate-800/80 text-[11px] text-slate-400">
            <span>Intensity Scale:</span>
            {[
              { label: 'No Data', pct: 0 },
              { label: 'LOW (≤25%)', pct: 15 },
              { label: 'MODERATE (≤50%)', pct: 40 },
              { label: 'HIGH (≤75%)', pct: 65 },
              { label: 'VERY HIGH (≤100%)', pct: 90 },
              { label: 'OVER (>100%)', pct: 115 },
            ].map((item) => {
              const c = getHeatColor(item.pct);
              return (
                <span key={item.label} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-3.5 h-3.5 rounded border inline-block"
                    style={{ backgroundColor: c.bg, borderColor: c.border }}
                  />
                  <span>{item.label}</span>
                </span>
              );
            })}
          </div>
        </GlassCard>
      )}

      {/* Category-Wise Peak Hour Comparison */}
      {loading ? (
        <TableSkeleton rows={6} />
      ) : (
        <GlassCard delay={0.24}>
          <div className="mb-4">
            <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-violet-400" />
              Category-wise Peak Hour Comparison
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Typical peak congestion hour vs lowest-crowd window across Karnataka event categories
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-700/70 text-slate-400 uppercase text-[11px]">
                  <th className="py-2.5 pr-4">Event Category</th>
                  <th className="py-2.5 px-3">Peak Window</th>
                  <th className="py-2.5 px-3">Recommended Low-Crowd</th>
                  <th className="py-2.5 px-3">Peak Crowd %</th>
                  <th className="py-2.5 px-3">Severity</th>
                  <th className="py-2.5 pl-3">Avg Attendance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {categoryPeaks.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No category-wise peak data found for these filters.
                    </td>
                  </tr>
                ) : (
                  categoryPeaks.map((row) => (
                    <tr key={row.category} className="hover:bg-navy-800/40 transition">
                      <td className="py-3 pr-4 font-semibold text-white">{row.category}</td>
                      <td className="py-3 px-3 text-rose-300 font-medium">{row.peak_window}</td>
                      <td className="py-3 px-3 text-emerald-300 font-medium">{row.low_window}</td>
                      <td className="py-3 px-3 w-44">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-electric-400 to-violet-500"
                              style={{ width: `${Math.min(100, row.avg_crowd_percentage)}%` }}
                            />
                          </div>
                          <span className="text-slate-200 font-semibold w-12 text-right">
                            {row.avg_crowd_percentage.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <CrowdBadge level={row.crowd_level} showDot />
                      </td>
                      <td className="py-3 pl-3 text-slate-300">
                        {row.avg_attendance.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}
    </div>
  );
}
