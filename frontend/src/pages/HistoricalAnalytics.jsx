import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  ScatterChart,
  Scatter,
  LineChart,
  Line,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  BarChart3,
  Filter,
  ShieldAlert,
  Database,
  Cpu,
  CalendarRange,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassCard } from '../components/GlassCard';
import { PageHeader } from '../components/PageHeader';
import { AnimatedCounter } from '../components/AnimatedCounter';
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

const DATA_SOURCE_OPTIONS = [
  { value: '', label: 'All Data Sources' },
  { value: 'real_historical', label: 'Real Historical' },
  { value: 'manual_observation', label: 'Manual Observation' },
  { value: 'synthetic_demo', label: 'Synthetic Demo' },
];

const PROVENANCE_COLORS = {
  real_historical: '#10b981',
  manual_observation: '#38bdf8',
  synthetic_demo: '#f59e0b',
};

const PROVENANCE_LABELS = {
  real_historical: 'Real Historical',
  manual_observation: 'Manual Observation',
  synthetic_demo: 'Synthetic Demo',
};

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function DarkTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl bg-slate-900/95 border border-slate-700/80 px-3 py-2 shadow-xl text-xs">
      {label !== undefined && label !== '' && (
        <p className="font-semibold text-white mb-1">{label}</p>
      )}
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
            {typeof entry.value === 'number'
              ? entry.name.toLowerCase().includes('%') || entry.name.toLowerCase().includes('crowd')
                ? `${entry.value.toFixed(1)}%`
                : entry.value.toLocaleString('en-IN')
              : entry.value}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function HistoricalAnalytics() {
  const [districts, setDistricts] = useState([]);
  const [districtId, setDistrictId] = useState('');
  const [category, setCategory] = useState('');
  const [dataSource, setDataSource] = useState('');
  const [comparisonView, setComparisonView] = useState('scatter');

  const [analytics, setAnalytics] = useState(null);
  const [mlFallbackRuns, setMlFallbackRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .getDistricts()
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : res?.districts || res?.items || [];
        setDistricts(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [histRes, mlRes] = await Promise.all([
        api.getHistoricalAnalytics({
          district_id: districtId || undefined,
          category: category || undefined,
          data_source: dataSource || undefined,
        }),
        api.getMlStatus().catch(() => null),
      ]);
      setAnalytics(histRes || {});
      const statusRuns = mlRes?.evaluation_history || mlRes?.runs || mlRes?.history || [];
      setMlFallbackRuns(Array.isArray(statusRuns) ? statusRuns : []);
    } catch (err) {
      setError(err.message || 'Failed to load historical analytics.');
    } finally {
      setLoading(false);
    }
  }, [districtId, category, dataSource]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const monthlyData = useMemo(() => {
    const raw =
      analytics?.monthly_seasonality ||
      analytics?.monthly_trends ||
      analytics?.monthly ||
      [];
    if (!Array.isArray(raw) || raw.length === 0) return [];
    return raw.map((item, idx) => {
      const monthNum = Number(item.month ?? idx + 1);
      return {
        month: item.month_name || item.label || MONTH_NAMES[(monthNum - 1) % 12] || `M${monthNum}`,
        avg_crowd_percentage: Number(item.avg_crowd_percentage ?? item.avg_crowd_pct ?? item.crowd_percentage ?? 0),
        avg_attendance: Math.round(Number(item.avg_attendance ?? 0)),
        count: Number(item.count ?? item.event_count ?? 0),
      };
    });
  }, [analytics]);

  const categoryData = useMemo(() => {
    const raw =
      analytics?.category_breakdown ||
      analytics?.by_category ||
      analytics?.categories ||
      [];
    if (!Array.isArray(raw)) return [];
    return raw.map((item) => ({
      category: item.category || item.event_category || 'Other',
      avg_attendance: Math.round(Number(item.avg_attendance ?? 0)),
      avg_crowd_percentage: Number(item.avg_crowd_percentage ?? item.avg_crowd_pct ?? 0),
      count: Number(item.count ?? 0),
    }));
  }, [analytics]);

  const districtData = useMemo(() => {
    const raw =
      analytics?.district_comparison ||
      analytics?.top_districts ||
      analytics?.by_district ||
      analytics?.districts ||
      [];
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, 12).map((item) => ({
      district: item.district_name || item.district || 'Unknown',
      avg_crowd_percentage: Number(item.avg_crowd_percentage ?? item.avg_crowd_pct ?? 0),
      avg_attendance: Math.round(Number(item.avg_attendance ?? 0)),
      count: Number(item.count ?? 0),
    }));
  }, [analytics]);

  const provenanceData = useMemo(() => {
    const raw =
      analytics?.data_source_breakdown ||
      analytics?.provenance_breakdown ||
      analytics?.by_data_source;

    if (Array.isArray(raw)) {
      return raw.map((item) => {
        const key = item.data_source || item.source || item.name;
        return {
          key,
          name: PROVENANCE_LABELS[key] || key,
          value: Number(item.count ?? item.value ?? 0),
          color: PROVENANCE_COLORS[key] || '#94a3b8',
        };
      });
    }
    if (raw && typeof raw === 'object') {
      return ['real_historical', 'manual_observation', 'synthetic_demo']
        .map((key) => ({
          key,
          name: PROVENANCE_LABELS[key],
          value: Number(raw[key] ?? 0),
          color: PROVENANCE_COLORS[key],
        }))
        .filter((d) => d.value > 0);
    }
    return [];
  }, [analytics]);

  const actualVsPredicted = useMemo(() => {
    const raw =
      analytics?.actual_vs_predicted ||
      analytics?.prediction_comparison ||
      analytics?.scatter_points ||
      [];
    if (!Array.isArray(raw)) return [];
    return raw.map((pt, i) => ({
      index: i + 1,
      label: pt.label || pt.venue_name || pt.title || `Record #${i + 1}`,
      actual: Math.round(Number(pt.actual_attendance ?? pt.actual ?? 0)),
      predicted: Math.round(Number(pt.predicted_attendance ?? pt.predicted ?? 0)),
      crowd_pct: Number(pt.crowd_percentage ?? 0),
    }));
  }, [analytics]);

  const modelRuns = useMemo(() => {
    const runs =
      analytics?.model_runs ||
      analytics?.ml_runs ||
      analytics?.evaluation_history ||
      mlFallbackRuns;
    return Array.isArray(runs) ? runs : [];
  }, [analytics, mlFallbackRuns]);

  const summary = useMemo(() => {
    const s = analytics?.summary || analytics || {};
    const totalFromProv = provenanceData.reduce((acc, p) => acc + p.value, 0);
    const totalRecords = Number(s.total_records ?? totalFromProv ?? 0);
    const avgCrowd = Number(s.avg_crowd_percentage ?? s.avg_crowd_pct ?? 0);
    const avgAttendance = Number(s.avg_attendance ?? 0);
    const realCount =
      provenanceData.find((p) => p.key === 'real_historical')?.value ??
      Number(s.real_historical_count ?? s.data_sufficiency?.real_historical_count ?? 0);
    const manualCount =
      provenanceData.find((p) => p.key === 'manual_observation')?.value ??
      Number(s.manual_observation_count ?? s.data_sufficiency?.manual_observation_count ?? 0);
    const syntheticCount =
      provenanceData.find((p) => p.key === 'synthetic_demo')?.value ??
      Number(s.synthetic_demo_count ?? s.data_sufficiency?.synthetic_demo_count ?? 0);

    return {
      totalRecords,
      avgCrowd,
      avgAttendance,
      realCount,
      manualCount,
      syntheticCount,
      warningMessage:
        s.data_sufficiency?.warning_message ||
        analytics?.data_sufficiency?.warning_message ||
        'Real historical benchmark records and manual observations are combined with synthetic demonstration records for full 31-district coverage. Treat model outputs as planning estimates.',
    };
  }, [analytics, provenanceData]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Historical Crowd Analytics"
        subtitle="Multi-dimensional trends, seasonal peaks, district benchmarks, and transparent data provenance across Karnataka."
        badge="Recharts Analytics"
      />

      {/* Filter Bar */}
      <GlassCard className="p-4" delay={0.04}>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Filter className="w-4 h-4 text-electric-400" />
            Historical Dataset Filters
          </div>
          <button
            type="button"
            onClick={() => {
              setDistrictId('');
              setCategory('');
              setDataSource('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-xs font-medium text-slate-300 border border-slate-700/60 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">District</label>
            <select
              value={districtId}
              onChange={(e) => setDistrictId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            >
              <option value="">All 31 Karnataka Districts</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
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
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Data Provenance Source</label>
            <select
              value={dataSource}
              onChange={(e) => setDataSource(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
            >
              {DATA_SOURCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </GlassCard>

      {/* Data Provenance & Limitation Callout */}
      <GlassCard className="p-4 border border-amber-500/30 bg-amber-950/10" delay={0.07}>
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-amber-500/20 text-amber-300 shrink-0 mt-0.5">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display font-bold text-amber-200 text-sm">
                Data Provenance & Scientific Transparency Notice
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">
                Real: {summary.realCount}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px] font-semibold">
                Manual: {summary.manualCount}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-semibold">
                Synthetic Demo: {summary.syntheticCount}
              </span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              {summary.warningMessage}{' '}
              <span className="text-slate-400">
                Real historical benchmarks reflect documented Karnataka events (e.g., Mysuru Dasara,
                Bengaluru Tech Summit, Hampi Utsav), manual observations come from user field logs,
                and synthetic demo records populate baseline venue-hour distributions across all 31 districts.
              </span>
            </p>
          </div>
        </div>
      </GlassCard>

      {error && <ErrorState title="Analytics Load Failed" message={error} onRetry={fetchAnalytics} />}

      {/* KPI Summary Cards */}
      {loading ? (
        <CardSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <GlassCard delay={0.09}>
            <p className="text-xs text-slate-400 uppercase tracking-wider">Filtered Records</p>
            <p className="text-3xl font-display font-bold text-white mt-1">
              <AnimatedCounter value={summary.totalRecords} />
            </p>
            <p className="text-xs text-slate-400 mt-1">Historical event snapshots</p>
          </GlassCard>
          <GlassCard delay={0.12}>
            <p className="text-xs text-slate-400 uppercase tracking-wider">Average Crowd Load</p>
            <p className="text-3xl font-display font-bold text-electric-400 mt-1">
              <AnimatedCounter value={summary.avgCrowd} decimals={1} suffix="%" />
            </p>
            <p className="text-xs text-slate-400 mt-1">Mean venue capacity utilization</p>
          </GlassCard>
          <GlassCard delay={0.15}>
            <p className="text-xs text-slate-400 uppercase tracking-wider">Mean Attendance</p>
            <p className="text-3xl font-display font-bold text-violet-400 mt-1">
              <AnimatedCounter value={summary.avgAttendance} />
            </p>
            <p className="text-xs text-slate-400 mt-1">Attendees per recorded event</p>
          </GlassCard>
          <GlassCard delay={0.18}>
            <p className="text-xs text-slate-400 uppercase tracking-wider">Real + Manual Share</p>
            <p className="text-3xl font-display font-bold text-emerald-400 mt-1">
              <AnimatedCounter
                value={
                  summary.totalRecords > 0
                    ? ((summary.realCount + summary.manualCount) / summary.totalRecords) * 100
                    : 0
                }
                decimals={1}
                suffix="%"
              />
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {summary.realCount + summary.manualCount} verified/field records
            </p>
          </GlassCard>
        </div>
      )}

      {/* Charts Row 1: Monthly Seasonality + Provenance Pie */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <PanelSkeleton height="h-80" />
          </div>
          <PanelSkeleton height="h-80" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <GlassCard className="lg:col-span-2" delay={0.2}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                  <CalendarRange className="w-4 h-4 text-electric-400" />
                  Monthly Crowd Seasonality (Jan – Dec)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Festival and monsoon seasonality across Karnataka venues
                </p>
              </div>
            </div>
            <div className="h-72">
              {monthlyData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No monthly data for selected filters.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={monthlyData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="crowdSeasonGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.45} />
                        <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} unit="%" />
                    <Tooltip content={<DarkTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area
                      type="monotone"
                      dataKey="avg_crowd_percentage"
                      name="Avg Crowd %"
                      stroke="#38bdf8"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#crowdSeasonGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </GlassCard>

          <GlassCard delay={0.22}>
            <div className="mb-4">
              <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-400" />
                Data Provenance Split
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Real vs Manual vs Synthetic records
              </p>
            </div>
            <div className="h-72">
              {provenanceData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No provenance breakdown available.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={provenanceData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="45%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={4}
                    >
                      {provenanceData.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} stroke="#0a0f24" strokeWidth={2} />
                      ))}
                    </Pie>
                    <Tooltip content={<DarkTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </GlassCard>
        </div>
      )}

      {/* Charts Row 2: Category Breakdown + Top Districts */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <PanelSkeleton height="h-80" />
          <PanelSkeleton height="h-80" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <GlassCard delay={0.24}>
            <div className="mb-4">
              <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-violet-400" />
                Category Average Attendance & Crowd %
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Comparison across the 8 tracked Karnataka event categories
              </p>
            </div>
            <div className="h-72">
              {categoryData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No category data available.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryData} margin={{ top: 10, right: 16, left: 0, bottom: 28 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="category"
                      stroke="#94a3b8"
                      fontSize={10}
                      angle={-22}
                      textAnchor="end"
                      interval={0}
                    />
                    <YAxis yAxisId="left" stroke="#a78bfa" fontSize={11} />
                    <YAxis yAxisId="right" orientation="right" stroke="#38bdf8" fontSize={11} unit="%" />
                    <Tooltip content={<DarkTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 11, paddingTop: 12 }} />
                    <Bar
                      yAxisId="left"
                      dataKey="avg_attendance"
                      name="Avg Attendance"
                      fill="#8b5cf6"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      yAxisId="right"
                      dataKey="avg_crowd_percentage"
                      name="Avg Crowd %"
                      fill="#38bdf8"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </GlassCard>

          <GlassCard delay={0.26}>
            <div className="mb-4">
              <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-amber-400" />
                Top Districts Crowd Comparison
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Highest average crowd percentage by Karnataka district
              </p>
            </div>
            <div className="h-72">
              {districtData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No district comparison data available.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={districtData}
                    layout="vertical"
                    margin={{ top: 5, right: 20, left: 24, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis type="number" stroke="#94a3b8" fontSize={11} unit="%" />
                    <YAxis
                      type="category"
                      dataKey="district"
                      stroke="#cbd5e1"
                      fontSize={11}
                      width={110}
                    />
                    <Tooltip content={<DarkTooltip />} />
                    <Bar
                      dataKey="avg_crowd_percentage"
                      name="Avg Crowd %"
                      fill="#f59e0b"
                      radius={[0, 6, 6, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </GlassCard>
        </div>
      )}

      {/* Actual vs ML-Predicted Attendance */}
      {loading ? (
        <PanelSkeleton height="h-80" />
      ) : (
        <GlassCard delay={0.28}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display font-bold text-base text-white">
                Actual vs ML-Predicted Attendance Comparison
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspecting model fit and residual variance across recorded events
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-navy-900/90 p-1 border border-slate-700/70">
              <button
                type="button"
                onClick={() => setComparisonView('scatter')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  comparisonView === 'scatter'
                    ? 'bg-electric-500/20 text-electric-300 border border-electric-400/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Scatter Fit
              </button>
              <button
                type="button"
                onClick={() => setComparisonView('line')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  comparisonView === 'line'
                    ? 'bg-electric-500/20 text-electric-300 border border-electric-400/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Dual Line
              </button>
            </div>
          </div>

          <div className="h-72">
            {actualVsPredicted.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No paired actual vs predicted points available yet. Train the ML models in Dataset Management to generate comparisons.
              </div>
            ) : comparisonView === 'scatter' ? (
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    type="number"
                    dataKey="actual"
                    name="Actual Attendance"
                    stroke="#94a3b8"
                    fontSize={11}
                  />
                  <YAxis
                    type="number"
                    dataKey="predicted"
                    name="Predicted Attendance"
                    stroke="#94a3b8"
                    fontSize={11}
                  />
                  <ZAxis range={[60, 140]} />
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0]?.payload;
                      return (
                        <div className="rounded-xl bg-slate-900/95 border border-slate-700/80 px-3 py-2 text-xs shadow-xl">
                          <p className="font-semibold text-white mb-1">{p.label}</p>
                          <p className="text-emerald-300">
                            Actual: {p.actual.toLocaleString('en-IN')}
                          </p>
                          <p className="text-sky-300">
                            Predicted: {p.predicted.toLocaleString('en-IN')}
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Scatter
                    name="Events (Actual vs Predicted)"
                    data={actualVsPredicted}
                    fill="#38bdf8"
                  />
                </ScatterChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={actualVsPredicted} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} hide={actualVsPredicted.length > 18} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip content={<DarkTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    name="Actual Attendance"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="predicted"
                    name="ML Predicted"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </GlassCard>
      )}

      {/* ML Model Evaluation History Table */}
      {loading ? (
        <TableSkeleton rows={4} />
      ) : (
        <GlassCard delay={0.3}>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                <Cpu className="w-4 h-4 text-violet-400" />
                ML Model Evaluation History (MLModelRun)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Random Forest vs Gradient Boosting benchmark metrics across training iterations
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-700/70 text-slate-400 uppercase text-[11px]">
                  <th className="py-2.5 pr-4">Model</th>
                  <th className="py-2.5 px-3">MAE</th>
                  <th className="py-2.5 px-3">RMSE</th>
                  <th className="py-2.5 px-3">Test R²</th>
                  <th className="py-2.5 px-3">CV R²</th>
                  <th className="py-2.5 px-3">Samples (Real / Manual / Synth)</th>
                  <th className="py-2.5 pl-3">Trained At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {modelRuns.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      No ML evaluation runs recorded yet. Visit Dataset &amp; ML Management to trigger training.
                    </td>
                  </tr>
                ) : (
                  modelRuns.map((run, idx) => {
                    const r2 = Number(run.r2_score ?? run.r2 ?? 0);
                    const cvR2 = Number(run.cv_r2_score ?? run.cv_r2 ?? 0);
                    return (
                      <tr key={run.id ?? idx} className="hover:bg-navy-800/40 transition">
                        <td className="py-3 pr-4 font-semibold text-white">
                          <span className="inline-flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                String(run.model_name).toLowerCase().includes('forest')
                                  ? 'bg-emerald-400'
                                  : 'bg-violet-400'
                              }`}
                            />
                            {run.model_name}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-200">
                          {Number(run.mae ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                        </td>
                        <td className="py-3 px-3 text-slate-200">
                          {Number(run.rmse ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                        </td>
                        <td className="py-3 px-3 font-semibold text-electric-400">
                          {r2.toFixed(3)}
                        </td>
                        <td className="py-3 px-3 font-semibold text-violet-300">
                          {cvR2.toFixed(3)}
                        </td>
                        <td className="py-3 px-3 text-slate-300">
                          <span className="font-semibold text-white">
                            {run.training_samples ?? 0}
                          </span>{' '}
                          <span className="text-slate-400">
                            ({run.real_samples ?? 0} / {run.manual_samples ?? 0} /{' '}
                            {run.synthetic_samples ?? 0})
                          </span>
                        </td>
                        <td className="py-3 pl-3 text-slate-400">
                          {run.trained_at
                            ? new Date(run.trained_at).toLocaleString('en-IN', {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              })
                            : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}
    </div>
  );
}
