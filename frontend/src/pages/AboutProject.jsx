import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Cpu,
  Database,
  Globe2,
  Layers,
  ShieldCheck,
  ShieldAlert,
  Gauge,
  CheckCircle2,
  ArrowRight,
  GitBranch,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';
import { useThresholds } from '../context/ThresholdContext';
import { GlassCard } from '../components/GlassCard';
import { PageHeader } from '../components/PageHeader';
import { CrowdBadge } from '../components/CrowdBadge';
import { PanelSkeleton } from '../components/SkeletonLoader';
import { ErrorState } from '../components/ErrorState';

const INPUT_FEATURES = [
  { name: 'city', type: 'Categorical', desc: 'Karnataka city / town (OneHotEncoded)' },
  { name: 'venue_name', type: 'Categorical', desc: 'Target venue identifier (OneHotEncoded)' },
  { name: 'event_category', type: 'Categorical', desc: '8 event domains (Festivals, Concerts, Sports, etc.)' },
  { name: 'venue_capacity', type: 'Numeric', desc: 'Authorized venue capacity (StandardScaled)' },
  { name: 'day_of_week', type: 'Numeric (0–6)', desc: 'Monday=0 through Sunday=6 temporal index' },
  { name: 'month', type: 'Numeric (1–12)', desc: 'Seasonal / festival month indicator' },
  { name: 'is_weekend', type: 'Binary (0/1)', desc: 'Saturday/Sunday high-footfall flag' },
  { name: 'time_of_day', type: 'Numeric (0–23)', desc: 'Event start hour in 24h IST format' },
  { name: 'event_duration_hours', type: 'Numeric', desc: 'Scheduled event duration in hours' },
  { name: 'historical_avg_attendance', type: 'Numeric', desc: 'Venue/category historical baseline attendance' },
];

const ARCHITECTURE_LAYERS = [
  {
    layer: 'Presentation Layer',
    stack: 'React 18 • Vite • Tailwind CSS • Framer Motion • Recharts • React-Leaflet',
    role: '9 responsive dark-glassmorphism pages, interactive OpenStreetMap choropleth/markers, and real-time Recharts analytics.',
    accent: 'border-sky-500/30 bg-sky-500/5',
  },
  {
    layer: 'API & Validation Layer',
    stack: 'FastAPI • Pydantic v2 • REST JSON & CSV Streaming',
    role: 'Type-safe endpoints for 31 Karnataka districts, events, crowd inference, CSV dataset import/export, and threshold configuration.',
    accent: 'border-violet-500/30 bg-violet-500/5',
  },
  {
    layer: 'Machine Learning Engine',
    stack: 'Scikit-Learn • RandomForestRegressor • GradientBoostingRegressor • Joblib',
    role: 'Automated ColumnTransformer pipeline, 80/20 + cross-validation benchmarking, tree-variance confidence bounds, and 24h sweep.',
    accent: 'border-emerald-500/30 bg-emerald-500/5',
  },
  {
    layer: 'Persistence & Geo-Hierarchy',
    stack: 'SQLAlchemy 2.0 • Alembic • SQLite (Dev) / PostgreSQL (Prod)',
    role: 'Normalized State → District → City → Venue schema with explicit data provenance tracking and MLModelRun audit logs.',
    accent: 'border-amber-500/30 bg-amber-500/5',
  },
];

export default function AboutProject() {
  const { thresholds } = useThresholds();
  const [mlStatus, setMlStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchMlStatus = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getMlStatus();
      setMlStatus(res);
    } catch (err) {
      setError(err.message || 'Unable to fetch live ML status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMlStatus();
  }, [fetchMlStatus]);

  const parsedModels = useMemo(() => {
    if (!mlStatus) return [];
    const modelsObj = mlStatus.models || mlStatus.metrics || {};
    const list = [];

    if (modelsObj.random_forest) {
      list.push({ name: 'Random Forest Regressor', ...modelsObj.random_forest });
    }
    if (modelsObj.gradient_boosting) {
      list.push({ name: 'Gradient Boosting Regressor', ...modelsObj.gradient_boosting });
    }

    if (list.length === 0 && Array.isArray(mlStatus.evaluation_history)) {
      const seen = new Set();
      mlStatus.evaluation_history.forEach((run) => {
        if (!seen.has(run.model_name)) {
          seen.add(run.model_name);
          list.push({
            name: run.model_name,
            mae: run.mae,
            rmse: run.rmse,
            r2: run.r2_score ?? run.r2,
            cv_r2: run.cv_r2_score ?? run.cv_r2,
          });
        }
      });
    }
    return list;
  }, [mlStatus]);

  const dataCounts = useMemo(() => {
    const ds = mlStatus?.data_sufficiency || mlStatus?.dataset_summary || {};
    return {
      total: Number(ds.total_records ?? mlStatus?.training_samples ?? 0),
      real: Number(ds.real_historical_count ?? mlStatus?.real_samples ?? 0),
      manual: Number(ds.manual_observation_count ?? mlStatus?.manual_samples ?? 0),
      synthetic: Number(ds.synthetic_demo_count ?? mlStatus?.synthetic_samples ?? 0),
    };
  }, [mlStatus]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="About & Technical Documentation"
        subtitle="Third-Year AI & Data Science Mini Project: NammaCrowd AI — Karnataka Local Event Crowd Level Predictor."
        badge="Academic & Engineering Docs"
        action={
          <div className="flex items-center gap-2">
            <Link
              to="/predict"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-electric-500 to-violet-500 text-white text-xs font-semibold hover:opacity-95 transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Try Crowd Predictor
            </Link>
          </div>
        }
      />

      {/* Project Abstract & Objectives */}
      <GlassCard delay={0.04}>
        <div className="flex items-start gap-3 mb-4">
          <div className="p-2.5 rounded-xl bg-electric-500/15 text-electric-400 shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display font-bold text-lg text-white">
              1. Project Abstract &amp; Objectives
            </h2>
            <p className="text-xs text-slate-400">
              Proactive crowd safety, capacity planning, and congestion avoidance across all 31 Karnataka districts
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          Large public gatherings—ranging from <strong className="text-white">Mysuru Dasara</strong> and{' '}
          <strong className="text-white">Bengaluru Tech Summit</strong> to temple jathres, stadium matches, and
          inter-collegiate fests—frequently experience unpredictable surges that strain entry gates, transit corridors,
          and emergency response teams. <strong className="text-electric-400">NammaCrowd AI</strong> addresses this by
          combining historical event attendance records with genuine <strong className="text-white">Scikit-learn</strong>{' '}
          ensemble regressors to forecast expected attendance, quantify uncertainty intervals, classify capacity
          saturation, and recommend off-peak arrival windows across all <strong className="text-white">31 districts of Karnataka</strong>.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5">
          {[
            {
              title: 'Prevent Over-Capacity Incidents',
              body: 'Predict crowd percentage relative to venue capacity before event day so organizers can scale barricading and medical support.',
            },
            {
              title: '24-Hour Peak Window Discovery',
              body: 'Sweep all 24 hours (00:00–23:00) through the trained ML pipeline to surface top congestion hours and low-crowd alternatives.',
            },
            {
              title: 'Transparent & Reproducible AI',
              body: 'Separates real benchmarks, manual observations, and synthetic demo records while exposing live MAE, RMSE, R², and CV R².',
            },
          ].map((obj) => (
            <div
              key={obj.title}
              className="p-4 rounded-xl bg-navy-900/75 border border-slate-800/80 space-y-1.5"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-electric-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                {obj.title}
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{obj.body}</p>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* System Architecture */}
      <GlassCard delay={0.08}>
        <div className="flex items-start gap-3 mb-4">
          <div className="p-2.5 rounded-xl bg-violet-500/15 text-violet-400 shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display font-bold text-lg text-white">
              2. Full-Stack System Architecture
            </h2>
            <p className="text-xs text-slate-400">
              Decoupled React SPA + FastAPI REST backend + Scikit-learn ML engine + SQLAlchemy ORM
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ARCHITECTURE_LAYERS.map((item) => (
            <div key={item.layer} className={`p-4 rounded-xl border ${item.accent}`}>
              <h3 className="text-sm font-display font-bold text-white">{item.layer}</h3>
              <p className="text-[11px] font-semibold text-electric-300 mt-1">{item.stack}</p>
              <p className="text-xs text-slate-300 mt-2 leading-relaxed">{item.role}</p>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* ML Pipeline & Live Metrics */}
      {error && <ErrorState title="Live ML Status Unavailable" message={error} onRetry={fetchMlStatus} />}
      {loading ? (
        <PanelSkeleton height="h-72" />
      ) : (
        <GlassCard delay={0.12}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400 shrink-0">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-lg text-white">
                  3. Machine Learning Pipeline &amp; Live Evaluation Metrics
                </h2>
                <p className="text-xs text-slate-400">
                  Live telemetry queried directly from <code className="text-electric-300">/api/ml/status</code>
                </p>
              </div>
            </div>
            <Link
              to="/dataset"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-electric-400 hover:text-sky-300"
            >
              Retrain in Dataset &amp; ML <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Live Metrics Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
            {parsedModels.length > 0 ? (
              parsedModels.map((m) => (
                <div
                  key={m.name}
                  className="p-4 rounded-xl bg-navy-900/85 border border-slate-700/70 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">{m.name}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      Trained
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2 rounded-lg bg-slate-900/90">
                      <span className="text-[10px] text-slate-400 block">MAE</span>
                      <span className="font-bold text-white">
                        {Number(m.mae ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/90">
                      <span className="text-[10px] text-slate-400 block">RMSE</span>
                      <span className="font-bold text-white">
                        {Number(m.rmse ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/90">
                      <span className="text-[10px] text-slate-400 block">Test R²</span>
                      <span className="font-bold text-electric-400">
                        {Number(m.r2 ?? 0).toFixed(3)}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/90">
                      <span className="text-[10px] text-slate-400 block">CV R²</span>
                      <span className="font-bold text-violet-300">
                        {Number(m.cv_r2 ?? 0).toFixed(3)}
                      </span>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="lg:col-span-2 p-4 rounded-xl bg-navy-900/75 border border-slate-800 text-xs text-slate-400">
                ML models have not reported evaluation metrics yet. Use Dataset &amp; ML Management to train models.
              </div>
            )}

            <div className="p-4 rounded-xl bg-navy-900/85 border border-slate-700/70 space-y-2.5">
              <span className="text-xs font-bold text-white block">
                Active Training Corpus ({dataCounts.total} records)
              </span>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-emerald-300">Real Historical</span>
                  <span className="font-semibold text-white">{dataCounts.real}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sky-300">Manual Observation</span>
                  <span className="font-semibold text-white">{dataCounts.manual}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-amber-300">Synthetic Demo</span>
                  <span className="font-semibold text-white">{dataCounts.synthetic}</span>
                </div>
              </div>
              <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-800">
                Uncertainty bounds use Random Forest per-tree variance (10th–90th percentile / ±1.28σ)
                and Gradient Boosting residual quantiles.
              </p>
            </div>
          </div>

          {/* Preprocessing & Feature Table */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Feature Engineering &amp; Preprocessing Pipeline (ColumnTransformer)
            </h3>
            <p className="text-xs text-slate-400">
              Categorical features pass through <code className="text-sky-300">OneHotEncoder(handle_unknown=&quot;ignore&quot;)</code>{' '}
              while numeric features are normalized via <code className="text-sky-300">StandardScaler()</code> inside a
              unified Scikit-learn <code className="text-sky-300">Pipeline</code>.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {INPUT_FEATURES.map((feat) => (
                <div
                  key={feat.name}
                  className="p-3 rounded-xl bg-navy-900/70 border border-slate-800/90"
                >
                  <code className="text-[11px] font-bold text-electric-300">{feat.name}</code>
                  <span className="block text-[10px] text-violet-300 mt-0.5">{feat.type}</span>
                  <p className="text-[11px] text-slate-400 mt-1 leading-snug">{feat.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </GlassCard>
      )}

      {/* Crowd Classification System */}
      <GlassCard delay={0.16}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-400 shrink-0">
              <Gauge className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-white">
                4. Crowd Classification System (Active Thresholds)
              </h2>
              <p className="text-xs text-slate-400">
                Computed as <code className="text-electric-300">crowd_percentage = (estimated_attendance / venue_capacity) × 100</code>
              </p>
            </div>
          </div>
          <Link
            to="/settings"
            className="text-xs font-semibold text-electric-400 hover:text-sky-300 inline-flex items-center gap-1"
          >
            Customize Thresholds <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-700/70 text-slate-400 uppercase text-[11px]">
                <th className="py-2.5 pr-4">Level Badge</th>
                <th className="py-2.5 px-3">Active Capacity Range</th>
                <th className="py-2.5 px-3">Operational Guidance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {thresholds
                .slice()
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((t) => {
                  const rangeLabel =
                    t.max_pct === null || t.max_pct === undefined
                      ? `≥ ${t.min_pct}%`
                      : `${t.min_pct}% – ${t.max_pct}%`;
                  const guidanceMap = {
                    LOW: 'Free-flowing entry, minimal queue wait times, standard staffing.',
                    MODERATE: 'Comfortable crowd density; normal ticket & security lane flow.',
                    HIGH: 'Significant footfall; deploy directional signage and extra entry volunteers.',
                    'VERY HIGH': 'Near saturation; activate overflow holding zones and transit advisories.',
                    'OVER CAPACITY': 'Safety limit exceeded; restrict further entry and trigger crowd dispersal.',
                  };
                  return (
                    <tr key={t.level_name}>
                      <td className="py-3 pr-4">
                        <CrowdBadge level={t.level_name} />
                      </td>
                      <td className="py-3 px-3 font-semibold text-white">{rangeLabel}</td>
                      <td className="py-3 px-3 text-slate-300">
                        {guidanceMap[t.level_name] || 'Monitor crowd density closely.'}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Data Provenance, Multi-State Extensibility & API-Key-Free Guarantee */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <GlassCard className="border border-amber-500/25" delay={0.2}>
          <div className="flex items-center gap-2 mb-3">
            <ShieldAlert className="w-5 h-5 text-amber-400" />
            <h3 className="font-display font-bold text-base text-white">
              5. Data Provenance &amp; Caveats
            </h3>
          </div>
          <ul className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
            <li>
              <strong className="text-emerald-300">real_historical:</strong> Documented Karnataka
              event benchmarks (e.g., Mysuru Dasara, Bengaluru Tech Summit, Karaga, Hampi Utsav).
            </li>
            <li>
              <strong className="text-sky-300">manual_observation:</strong> Field attendance counts
              logged by coordinators via Event Detail or Dataset Management.
            </li>
            <li>
              <strong className="text-amber-300">synthetic_demo:</strong> Domain-calibrated
              synthetic records generated to provide coverage across all 31 districts and 24 hours.
            </li>
            <li className="text-slate-400 pt-1 border-t border-slate-800">
              <em>Accuracy Caveat:</em> Predictions reflect historical + synthetic distributions and
              should be treated as decision-support estimates rather than guaranteed headcounts.
            </li>
          </ul>
        </GlassCard>

        <GlassCard className="border border-violet-500/25" delay={0.22}>
          <div className="flex items-center gap-2 mb-3">
            <GitBranch className="w-5 h-5 text-violet-400" />
            <h3 className="font-display font-bold text-base text-white">
              6. Multi-State Extensibility
            </h3>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed mb-3">
            All spatial entities follow a normalized 4-tier relational hierarchy:
          </p>
          <div className="p-3 rounded-xl bg-navy-900/90 border border-slate-700/70 text-center text-xs font-semibold text-electric-300 mb-3">
            State → District → City → Venue
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            While seeded with all 31 districts of Karnataka (<code className="text-slate-200">code=&quot;KA&quot;</code>),
            onboarding Tamil Nadu, Maharashtra, or Kerala requires only inserting rows into{' '}
            <code className="text-slate-200">states</code> and child tables—zero schema migrations or
            ML code rewrites.
          </p>
        </GlassCard>

        <GlassCard className="border border-emerald-500/25" delay={0.24}>
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <h3 className="font-display font-bold text-base text-white">
              7. API-Key-Free Open Source
            </h3>
          </div>
          <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
            <p>
              Built deliberately with <strong className="text-white">zero paid API keys</strong> or
              external SaaS billing dependencies:
            </p>
            <ul className="space-y-1.5 text-slate-300">
              <li className="flex items-center gap-2">
                <Globe2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                OpenStreetMap tiles via Leaflet (no Google Maps key)
              </li>
              <li className="flex items-center gap-2">
                <Cpu className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                Local Scikit-learn inference (no paid LLM/cloud ML API)
              </li>
              <li className="flex items-center gap-2">
                <Database className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                Local SQLite / PostgreSQL storage with full CSV export
              </li>
            </ul>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
