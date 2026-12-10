import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MapPin,
  Building2,
  CalendarDays,
  Activity,
  Cpu,
  BrainCircuit,
  ArrowRight,
  Database,
  ShieldAlert,
  Sparkles,
  PieChart as PieIcon,
  BarChart2,
  Compass,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { api } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { GlassCard } from '../components/GlassCard';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { CrowdBadge } from '../components/CrowdBadge';
import { CardSkeleton, PanelSkeleton } from '../components/SkeletonLoader';
import { ErrorState } from '../components/ErrorState';
import { useThresholds } from '../context/ThresholdContext';
import { formatDate, formatNumber, formatShortHour } from '../utils/constants';

export default function HomeDashboard() {
  const { classifyPercentage, getLevelColor } = useThresholds();

  const [dashboard, setDashboard] = useState(null);
  const [mlStatus, setMlStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [distChartType, setDistChartType] = useState('bar');

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dashRes, mlRes] = await Promise.all([
        api.getDashboardAnalytics(),
        api.getMlStatus().catch(() => null),
      ]);
      setDashboard(dashRes);
      setMlStatus(mlRes);
    } catch (err) {
      setError(err.message || 'Unable to load dashboard analytics from FastAPI backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Karnataka Crowd Command Center"
          subtitle="Statewide venue readiness, ML model accuracy, and upcoming high-congestion events across all 31 districts."
        />
        <CardSkeleton count={5} />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <PanelSkeleton />
          <PanelSkeleton />
        </div>
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Karnataka Crowd Command Center"
          subtitle="Statewide venue readiness, ML model accuracy, and upcoming high-congestion events across all 31 districts."
        />
        <ErrorState message={error} onRetry={fetchData} />
      </div>
    );
  }

  const provenance = dashboard.data_source_breakdown || {};
  const realCount =
    provenance.real_historical ?? mlStatus?.data_sufficiency?.real_historical_count ?? 0;
  const manualCount =
    provenance.manual_observation ?? mlStatus?.data_sufficiency?.manual_observation_count ?? 0;
  const syntheticCount =
    provenance.synthetic_demo ?? mlStatus?.data_sufficiency?.synthetic_demo_count ?? 0;
  const totalHist =
    dashboard.total_historical_records || realCount + manualCount + syntheticCount;

  const bestModelKey = mlStatus?.best_model || 'random_forest';
  const bestMetrics = mlStatus?.[bestModelKey] || {};
  const bestR2 = dashboard.best_model_r2 ?? bestMetrics.r2 ?? 0;
  const bestMae = dashboard.best_model_mae ?? bestMetrics.mae ?? 0;
  const bestModelLabel =
    dashboard.best_model_name ||
    (bestModelKey === 'gradient_boosting' ? 'Gradient Boosting' : 'Random Forest');

  const crowdDistribution = (dashboard.crowd_level_distribution || []).map((item) => ({
    ...item,
    fill: getLevelColor(item.level) || item.color_hex || '#38bdf8',
  }));

  const districtChartData = (dashboard.district_summary || []).slice(0, 10);
  const upcomingEvents = dashboard.upcoming_events || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Karnataka Crowd Command Center"
        subtitle="Real-time ML crowd intelligence across 31 districts, verified venues, and open historical benchmarks."
        badge="NammaCrowd AI"
        action={
          <div className="flex items-center gap-2.5">
            <Link
              to="/map"
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition"
            >
              <MapPin className="w-3.5 h-3.5 text-electric-400" />
              31-District Map
            </Link>
            <Link
              to="/predict"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-electric-500 hover:from-violet-500 hover:to-electric-400 text-white text-xs font-semibold shadow-glow-purple transition"
            >
              <BrainCircuit className="w-4 h-4" />
              Run Instant Prediction
            </Link>
          </div>
        }
      />

      {/* 5 Animated KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <GlassCard hover delay={0.0}>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Districts Covered</span>
            <MapPin className="w-4 h-4 text-electric-400" />
          </div>
          <div className="text-3xl font-display font-bold text-white mt-2">
            <AnimatedCounter value={dashboard.total_districts ?? 31} />
          </div>
          <p className="text-[11px] text-slate-400 mt-1">All Karnataka districts active</p>
        </GlassCard>

        <GlassCard hover delay={0.05}>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Verified Venues</span>
            <Building2 className="w-4 h-4 text-violet-400" />
          </div>
          <div className="text-3xl font-display font-bold text-white mt-2">
            <AnimatedCounter value={dashboard.total_venues ?? 0} />
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Stadiums, palaces & halls</p>
        </GlassCard>

        <GlassCard hover delay={0.1}>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Events</span>
            <CalendarDays className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-3xl font-display font-bold text-white mt-2">
            <AnimatedCounter value={dashboard.total_events ?? 0} />
          </div>
          <p className="text-[11px] text-amber-300 mt-1">
            {dashboard.high_crowd_events_count ?? 0} high/very-high crowd alerts
          </p>
        </GlassCard>

        <GlassCard hover delay={0.15}>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Avg Crowd Fill</span>
            <Activity className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-3xl font-display font-bold text-white mt-2">
            <AnimatedCounter value={dashboard.avg_crowd_percentage ?? 0} decimals={1} suffix="%" />
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Mean venue utilization</p>
        </GlassCard>

        <GlassCard hover delay={0.2} className="border-violet-500/30">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Best ML Model</span>
            <Cpu className="w-4 h-4 text-violet-400" />
          </div>
          <div className="text-2xl font-display font-bold text-electric-300 mt-2">
            R² <AnimatedCounter value={bestR2} decimals={3} />
          </div>
          <p className="text-[11px] text-slate-300 mt-1 truncate">
            {bestModelLabel} • MAE ±{formatNumber(bestMae)}
          </p>
        </GlassCard>
      </div>

      {/* Data Provenance Transparency Banner */}
      <GlassCard className="border-sky-500/25 bg-gradient-to-r from-navy-900/90 via-navy-800/70 to-navy-900/90">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-sky-500/15 text-electric-400 border border-sky-500/30 shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-display font-bold text-white">
                  Data Provenance & Benchmark Transparency
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                  {formatNumber(totalHist)} Total Training Records
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1 max-w-3xl">
                NammaCrowd AI separates verified historical records, live community observations, and
                synthetic demonstration samples so planners always know the evidence behind every forecast.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs">
              <span className="text-emerald-300 font-bold">{formatNumber(realCount)}</span>{' '}
              <span className="text-slate-300">real_historical</span>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-xs">
              <span className="text-sky-300 font-bold">{formatNumber(manualCount)}</span>{' '}
              <span className="text-slate-300">manual_observation</span>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs">
              <span className="text-amber-300 font-bold">{formatNumber(syntheticCount)}</span>{' '}
              <span className="text-slate-300">synthetic_demo</span>
            </div>
            <Link
              to="/dataset"
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition"
            >
              Manage Dataset →
            </Link>
          </div>
        </div>
        {mlStatus?.data_sufficiency?.is_limited_real_data && (
          <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center gap-2 text-[11px] text-amber-300">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>{mlStatus.data_sufficiency.warning_message}</span>
          </div>
        )}
      </GlassCard>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Crowd Level Distribution */}
        <GlassCard className="lg:col-span-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-display font-bold text-white">
                Crowd Level Distribution
              </h2>
              <p className="text-xs text-slate-400">Events grouped by capacity severity</p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-navy-950/90 border border-slate-800">
              <button
                type="button"
                onClick={() => setDistChartType('bar')}
                className={`p-1.5 rounded-lg transition ${
                  distChartType === 'bar'
                    ? 'bg-violet-600/30 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Bar Chart"
              >
                <BarChart2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDistChartType('pie')}
                className={`p-1.5 rounded-lg transition ${
                  distChartType === 'pie'
                    ? 'bg-violet-600/30 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Pie Chart"
              >
                <PieIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {distChartType === 'bar' ? (
                <BarChart data={crowdDistribution} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="level" stroke="#94a3b8" tick={{ fontSize: 10 }} />
                  <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: 'rgba(56,189,248,0.3)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                    formatter={(val) => [`${val} events`, 'Count']}
                  />
                  <Bar dataKey="count" radius={[8, 8, 0, 0]}>
                    {crowdDistribution.map((entry, index) => (
                      <Cell key={index} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              ) : (
                <PieChart>
                  <Pie
                    data={crowdDistribution}
                    dataKey="count"
                    nameKey="level"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={88}
                    paddingAngle={3}
                  >
                    {crowdDistribution.map((entry, index) => (
                      <Cell key={index} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: 'rgba(56,189,248,0.3)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              )}
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-800/80">
            {crowdDistribution.map((d) => (
              <span
                key={d.level}
                className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 px-2 py-0.5 rounded-lg bg-navy-950/60 border border-slate-800"
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: d.fill }} />
                {d.level}: <strong className="text-white">{d.count}</strong>
              </span>
            ))}
          </div>
        </GlassCard>

        {/* District Crowd Overview */}
        <GlassCard className="lg:col-span-7 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-display font-bold text-white">
                District Crowd Overview (Top 10 Active Districts)
              </h2>
              <p className="text-xs text-slate-400">
                Average crowd fill % across scheduled Karnataka district events
              </p>
            </div>
            <Link
              to="/analytics"
              className="text-xs font-semibold text-electric-400 hover:text-electric-300 transition shrink-0"
            >
              Full Analytics →
            </Link>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={districtChartData} margin={{ top: 8, right: 12, left: -8, bottom: 28 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  dataKey="district_name"
                  stroke="#94a3b8"
                  tick={{ fontSize: 10 }}
                  angle={-22}
                  textAnchor="end"
                  interval={0}
                />
                <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: 'rgba(139,92,246,0.35)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  formatter={(val, name) =>
                    name === 'avg_crowd_percentage'
                      ? [`${val}%`, 'Avg Crowd %']
                      : [val, name]
                  }
                />
                <Bar dataKey="avg_crowd_percentage" radius={[8, 8, 0, 0]} fill="#38bdf8">
                  {districtChartData.map((entry, idx) => (
                    <Cell
                      key={entry.district_id || idx}
                      fill={getLevelColor(classifyPercentage(entry.avg_crowd_percentage))}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>

      {/* Upcoming Events + Quick Prediction CTA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <GlassCard className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold text-white">
                Upcoming & Featured Karnataka Events
              </h2>
              <p className="text-xs text-slate-400">
                Click any event to inspect its venue map, 24h ML profile & log observed attendance
              </p>
            </div>
            <Link
              to="/events"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-electric-400 hover:text-electric-300 transition shrink-0"
            >
              <Compass className="w-3.5 h-3.5" />
              Explore All Events
            </Link>
          </div>

          {upcomingEvents.length === 0 ? (
            <p className="text-xs text-slate-400 py-6">No events available yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {upcomingEvents.map((ev) => {
                const attendance = ev.actual_attendance ?? ev.predicted_attendance ?? 0;
                const pct =
                  ev.crowd_percentage ??
                  (ev.venue_capacity ? (attendance / ev.venue_capacity) * 100 : 0);
                return (
                  <Link
                    key={ev.id}
                    to={`/events/${ev.id}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 px-2 -mx-2 rounded-xl hover:bg-slate-800/40 transition group"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-white group-hover:text-electric-400 transition truncate">
                          {ev.title}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-violet-500/15 text-violet-300 border border-violet-500/25">
                          {ev.category}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        {ev.venue_name} • {ev.city_name}, {ev.district_name} • {formatDate(ev.event_date)} at{' '}
                        {formatShortHour(ev.start_hour)}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="text-xs font-bold text-white">
                          {formatNumber(attendance)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          of {formatNumber(ev.venue_capacity)}
                        </div>
                      </div>
                      <CrowdBadge percentage={pct} />
                      <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-electric-400 transition" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </GlassCard>

        {/* Quick Instant Crowd Prediction Card */}
        <GlassCard className="lg:col-span-4 border-violet-500/35 bg-gradient-to-br from-violet-950/40 via-navy-900/90 to-sky-950/30 space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-500 to-electric-400 flex items-center justify-center shadow-glow-purple">
            <Sparkles className="w-6 h-6 text-white" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-display font-bold text-white">
              Run Instant Crowd Prediction
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Planning a festival, concert, tech expo, or college fest anywhere in Karnataka? Forecast
              expected turnout, 80% confidence bounds, and off-peak entry hours in seconds.
            </p>
          </div>

          <div className="space-y-2 text-xs text-slate-300 bg-navy-950/60 rounded-xl p-3.5 border border-slate-800">
            <div className="flex justify-between">
              <span className="text-slate-400">Models Available</span>
              <span className="font-semibold text-white">RF, GB & Ensemble</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Geographic Scope</span>
              <span className="font-semibold text-electric-300">31 Karnataka Districts</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">External API Keys</span>
              <span className="font-semibold text-emerald-300">Zero Required</span>
            </div>
          </div>

          <div className="space-y-2.5">
            <Link
              to="/predict"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-electric-500 hover:from-violet-500 hover:to-electric-400 text-white text-xs font-semibold shadow-glow transition"
            >
              <BrainCircuit className="w-4 h-4" />
              Open ML Prediction Studio
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/peak-hours"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition"
            >
              Explore Peak Hour Trends
            </Link>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
