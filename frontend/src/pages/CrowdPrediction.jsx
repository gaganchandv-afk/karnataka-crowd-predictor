import React, { useCallback, useEffect, useState } from 'react';
import {
  BrainCircuit,
  Sparkles,
  Clock,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  History,
  Sliders,
  Award,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { api } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { GlassCard } from '../components/GlassCard';
import { CrowdBadge } from '../components/CrowdBadge';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { PanelSkeleton, TableSkeleton } from '../components/SkeletonLoader';
import { ErrorState } from '../components/ErrorState';
import { useThresholds } from '../context/ThresholdContext';
import { EVENT_CATEGORIES, formatDate, formatNumber, formatShortHour } from '../utils/constants';

export default function CrowdPrediction() {
  const { classifyPercentage } = useThresholds();

  const [states, setStates] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [cities, setCities] = useState([]);
  const [venues, setVenues] = useState([]);
  const [history, setHistory] = useState([]);

  const [customVenueMode, setCustomVenueMode] = useState(false);
  const [venueAvgHint, setVenueAvgHint] = useState(null);

  const [form, setForm] = useState({
    state_id: 1,
    district_id: '',
    city_id: '',
    venue_id: '',
    custom_venue_name: '',
    event_category: 'Festivals',
    venue_capacity: 5000,
    event_date: new Date().toISOString().slice(0, 10),
    time_of_day: 18,
    event_duration_hours: 4,
    historical_attendance: '',
    model_type: 'random_forest',
    event_title: '',
    save_prediction: true,
  });

  const [predicting, setPredicting] = useState(false);
  const [predictError, setPredictError] = useState('');
  const [result, setResult] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const rows = await api.getPredictionHistory(15);
      setHistory(Array.isArray(rows) ? rows : []);
    } catch {
      // keep existing history
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
    api
      .getStates()
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setStates(list);
        if (list.length > 0) {
          const ka = list.find((s) => s.name.toLowerCase() === 'karnataka') || list[0];
          setForm((prev) => ({ ...prev, state_id: ka.id }));
        }
      })
      .catch(() => {});
  }, [loadHistory]);

  // Load districts for selected state
  useEffect(() => {
    if (!form.state_id) return;
    api
      .getDistricts(form.state_id)
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setDistricts(list);
        if (list.length > 0) {
          const defaultDist = list.find((d) => d.name.includes('Bengaluru')) || list[0];
          setForm((prev) => ({ ...prev, district_id: String(defaultDist.id), city_id: '', venue_id: '' }));
        } else {
          setCities([]);
          setVenues([]);
          setForm((prev) => ({ ...prev, district_id: '', city_id: '', venue_id: '' }));
        }
      })
      .catch(() => setDistricts([]));
  }, [form.state_id]);

  // Load cities for selected district
  useEffect(() => {
    if (!form.district_id) {
      setCities([]);
      return;
    }
    api
      .getCities(form.district_id)
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setCities(list);
        if (list.length > 0) {
          setForm((prev) => ({ ...prev, city_id: String(list[0].id), venue_id: '' }));
        } else {
          setVenues([]);
          setForm((prev) => ({ ...prev, city_id: '', venue_id: '' }));
        }
      })
      .catch(() => setCities([]));
  }, [form.district_id]);

  // Load venues for selected city
  useEffect(() => {
    if (!form.city_id) {
      setVenues([]);
      return;
    }
    api
      .getVenues({ city_id: form.city_id })
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setVenues(list);
        if (list.length > 0) {
          const first = list[0];
          setCustomVenueMode(false);
          setVenueAvgHint(first.avg_historical_attendance ?? null);
          setForm((prev) => ({
            ...prev,
            venue_id: String(first.id),
            venue_capacity: first.capacity,
            historical_attendance:
              first.avg_historical_attendance !== null && first.avg_historical_attendance !== undefined
                ? String(first.avg_historical_attendance)
                : '',
          }));
        } else {
          setCustomVenueMode(true);
          setVenueAvgHint(null);
          setForm((prev) => ({ ...prev, venue_id: '' }));
        }
      })
      .catch(() => setVenues([]));
  }, [form.city_id]);

  const handleVenueSelect = (venueId) => {
    if (venueId === '__custom__') {
      setCustomVenueMode(true);
      setVenueAvgHint(null);
      setForm((prev) => ({ ...prev, venue_id: '', historical_attendance: '' }));
      return;
    }
    setCustomVenueMode(false);
    const selected = venues.find((v) => String(v.id) === String(venueId));
    if (selected) {
      setVenueAvgHint(selected.avg_historical_attendance ?? null);
      setForm((prev) => ({
        ...prev,
        venue_id: String(selected.id),
        venue_capacity: selected.capacity,
        historical_attendance:
          selected.avg_historical_attendance !== null && selected.avg_historical_attendance !== undefined
            ? String(selected.avg_historical_attendance)
            : '',
      }));
    }
  };

  const handlePredict = async (e) => {
    if (e) e.preventDefault();
    setPredicting(true);
    setPredictError('');

    try {
      const selectedDistrict = districts.find((d) => String(d.id) === String(form.district_id));
      const selectedCity = cities.find((c) => String(c.id) === String(form.city_id));
      const selectedVenue = venues.find((v) => String(v.id) === String(form.venue_id));

      const payload = {
        state_id: Number(form.state_id) || 1,
        district_id: form.district_id ? Number(form.district_id) : undefined,
        city_id: form.city_id ? Number(form.city_id) : undefined,
        venue_id: !customVenueMode && form.venue_id ? Number(form.venue_id) : undefined,
        district_name: selectedDistrict?.name,
        city_name: selectedCity?.name,
        venue_name: customVenueMode
          ? form.custom_venue_name.trim() || 'Custom Karnataka Venue'
          : selectedVenue?.name,
        event_category: form.event_category,
        venue_capacity: Math.max(50, Number(form.venue_capacity) || 1000),
        event_date: form.event_date,
        time_of_day: Number(form.time_of_day),
        event_duration_hours: Number(form.event_duration_hours),
        historical_attendance:
          form.historical_attendance !== '' ? Number(form.historical_attendance) : null,
        model_type: form.model_type,
        save_prediction: Boolean(form.save_prediction),
        event_title: form.event_title.trim() || undefined,
      };

      const res = await api.predictCrowd(payload);
      setResult(res);
      if (form.save_prediction) {
        loadHistory();
      }
    } catch (err) {
      setPredictError(err.message || 'Prediction request failed.');
    } finally {
      setPredicting(false);
    }
  };

  const dynamicLevel = result ? classifyPercentage(result.crowd_percentage) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="ML Crowd Prediction Studio"
        subtitle="Configure Karnataka location, venue capacity, date, and timing to run Random Forest, Gradient Boosting, or Ensemble crowd forecasts."
        badge="Scikit-Learn Engine"
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Form Panel */}
        <GlassCard className="xl:col-span-5">
          <div className="flex items-center gap-2.5 mb-5">
            <div className="p-2 rounded-xl bg-violet-500/20 text-violet-300 border border-violet-500/30">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-display font-bold text-white">Event Parameters</h2>
              <p className="text-[11px] text-slate-400">Cascading location lookup with capacity override</p>
            </div>
          </div>

          <form onSubmit={handlePredict} className="space-y-4">
            {/* State & District */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">State</label>
                <select
                  value={form.state_id}
                  onChange={(e) => setForm((p) => ({ ...p, state_id: Number(e.target.value) }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                >
                  {states.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                  {states.length === 0 && <option value={1}>Karnataka (KA)</option>}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">District</label>
                <select
                  value={form.district_id}
                  onChange={(e) => setForm((p) => ({ ...p, district_id: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                >
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* City & Venue */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">City</label>
                <select
                  value={form.city_id}
                  onChange={(e) => setForm((p) => ({ ...p, city_id: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                >
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Venue</label>
                <select
                  value={customVenueMode ? '__custom__' : form.venue_id}
                  onChange={(e) => handleVenueSelect(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                >
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({formatNumber(v.capacity)})
                    </option>
                  ))}
                  <option value="__custom__">+ Custom / Unlisted Venue</option>
                </select>
              </div>
            </div>

            {customVenueMode && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Custom Venue Name</label>
                <input
                  type="text"
                  value={form.custom_venue_name}
                  onChange={(e) => setForm((p) => ({ ...p, custom_venue_name: e.target.value }))}
                  placeholder="e.g., Town Hall Ground"
                  className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                />
              </div>
            )}

            {/* Event Title & Category */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Event Category *</label>
                <select
                  value={form.event_category}
                  onChange={(e) => setForm((p) => ({ ...p, event_category: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                >
                  {EVENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Event Title <span className="text-slate-500">(optional)</span>
                </label>
                <input
                  type="text"
                  value={form.event_title}
                  onChange={(e) => setForm((p) => ({ ...p, event_title: e.target.value }))}
                  placeholder="e.g., Karaga Festival Night"
                  className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                />
              </div>
            </div>

            {/* Capacity & Historical Attendance */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Venue Capacity *
                </label>
                <input
                  type="number"
                  min="50"
                  max="2000000"
                  required
                  value={form.venue_capacity}
                  onChange={(e) => setForm((p) => ({ ...p, venue_capacity: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Historical Attendance <span className="text-slate-500">(optional)</span>
                </label>
                <input
                  type="number"
                  min="0"
                  max="3000000"
                  value={form.historical_attendance}
                  onChange={(e) => setForm((p) => ({ ...p, historical_attendance: e.target.value }))}
                  placeholder={venueAvgHint ? `Venue avg: ${formatNumber(venueAvgHint)}` : 'Auto from DB'}
                  className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                />
              </div>
            </div>

            {/* Date & Duration */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Event Date *</label>
                <input
                  type="date"
                  required
                  value={form.event_date}
                  onChange={(e) => setForm((p) => ({ ...p, event_date: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Duration (hours)
                </label>
                <input
                  type="number"
                  min="0.5"
                  max="24"
                  step="0.5"
                  required
                  value={form.event_duration_hours}
                  onChange={(e) => setForm((p) => ({ ...p, event_duration_hours: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-navy-950/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-electric-400"
                />
              </div>
            </div>

            {/* Time of Day Slider + Select */}
            <div className="p-3.5 rounded-xl bg-navy-950/70 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-electric-400" />
                  Time of Day
                </span>
                <span className="font-bold text-electric-300">{formatShortHour(form.time_of_day)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="23"
                value={form.time_of_day}
                onChange={(e) => setForm((p) => ({ ...p, time_of_day: Number(e.target.value) }))}
                className="w-full accent-violet-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>00:00</span>
                <span>06:00</span>
                <span>12:00</span>
                <span>18:00</span>
                <span>23:00</span>
              </div>
            </div>

            {/* Model Selector */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">ML Model</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'random_forest', label: 'Random Forest' },
                  { id: 'gradient_boosting', label: 'Grad. Boosting' },
                  { id: 'ensemble', label: 'Ensemble' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, model_type: m.id }))}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                      form.model_type === m.id
                        ? 'bg-violet-600/25 border-violet-500/60 text-white shadow-glow-purple'
                        : 'bg-navy-950/70 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Save checkbox */}
            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={form.save_prediction}
                onChange={(e) => setForm((p) => ({ ...p, save_prediction: e.target.checked }))}
                className="rounded border-slate-600 bg-navy-950 text-violet-500 focus:ring-violet-500"
              />
              <span>Save this forecast to Prediction History</span>
            </label>

            {predictError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
                {predictError}
              </div>
            )}

            <button
              type="submit"
              disabled={predicting}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-electric-500 hover:from-violet-500 hover:to-electric-400 text-white text-sm font-semibold shadow-glow-purple transition disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {predicting ? 'Running ML Inference...' : 'Predict Crowd Level'}
            </button>
          </form>
        </GlassCard>

        {/* Right Results Panel */}
        <div className="xl:col-span-7 space-y-6">
          {predicting && !result ? (
            <PanelSkeleton height="h-96" />
          ) : !result ? (
            <GlassCard className="py-16 text-center space-y-4 border-dashed border-slate-700/80">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-violet-500/20 to-electric-500/20 border border-violet-500/30 flex items-center justify-center">
                <BrainCircuit className="w-7 h-7 text-electric-400" />
              </div>
              <div className="max-w-md mx-auto space-y-1.5">
                <h3 className="text-lg font-display font-bold text-white">
                  Ready to Forecast Karnataka Crowds
                </h3>
                <p className="text-xs text-slate-400">
                  Select a Karnataka district, city, and venue on the left and click{' '}
                  <strong className="text-slate-200">Predict Crowd Level</strong> to generate a 24-hour
                  attendance curve, uncertainty interval, and model comparison.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handlePredict()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition"
              >
                <Sparkles className="w-4 h-4" />
                Run Quick Forecast Now
              </button>
            </GlassCard>
          ) : (
            <>
              {/* Data Sufficiency Banner */}
              {result.data_sufficiency?.is_limited_real_data && (
                <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Training Data Provenance:</span>{' '}
                    {result.data_sufficiency.warning_message}
                  </div>
                </div>
              )}

              {/* Primary Prediction Card */}
              <GlassCard className="border-electric-500/25 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                        Forecast Output ({result.model_used.replace('_', ' ')})
                      </span>
                      {result.prediction_id && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3" />
                          Saved #{result.prediction_id}
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline gap-3 mt-1.5 flex-wrap">
                      <span className="text-4xl font-display font-extrabold text-white">
                        <AnimatedCounter value={result.estimated_attendance} />
                      </span>
                      <span className="text-sm text-slate-400">
                        / {formatNumber(result.venue_capacity)} capacity
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:items-end gap-1.5">
                    <CrowdBadge level={dynamicLevel} percentage={result.crowd_percentage} className="text-sm px-3.5 py-1.5" />
                    <span className="text-xs text-slate-400">
                      80% Interval: {formatNumber(result.uncertainty_low)} – {formatNumber(result.uncertainty_high)}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-300 bg-navy-950/60 border border-slate-800 rounded-xl p-3">
                  {result.confidence_note} (Historical baseline used: {formatNumber(result.historical_baseline_used)})
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs font-semibold text-amber-300 mb-2 flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5" />
                      Peak Hours
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {(result.peak_hours || []).map((hr) => (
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
                    <p className="text-xs font-semibold text-emerald-300 mb-2">
                      Less Crowded Recommendations
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {(result.less_crowded_recommendations || []).map((hr) => (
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

              {/* 24-Hour Curve */}
              <GlassCard>
                <div className="mb-3">
                  <h3 className="text-sm font-display font-bold text-white">
                    24-Hour ML Crowd Curve
                  </h3>
                  <p className="text-xs text-slate-400">
                    Hourly predicted attendance showing peak congestion & quieter entry windows
                  </p>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={result.hourly_profile || []} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="predCurveGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.5} />
                          <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.05} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="label" stroke="#94a3b8" tick={{ fontSize: 11 }} interval={2} />
                      <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: 'rgba(139,92,246,0.35)',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#f8fafc',
                        }}
                        formatter={(val) => [`${formatNumber(val)} attendees`, 'Estimated']}
                      />
                      <Area
                        type="monotone"
                        dataKey="estimated_attendance"
                        stroke="#a78bfa"
                        strokeWidth={2.5}
                        fill="url(#predCurveGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </GlassCard>

              {/* Model Comparison & Feature Importance */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <GlassCard className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Award className="w-4 h-4 text-electric-400" />
                    <h3 className="text-sm font-display font-bold text-white">
                      Random Forest vs Gradient Boosting
                    </h3>
                  </div>

                  <div className="space-y-3">
                    {['random_forest', 'gradient_boosting'].map((key) => {
                      const m = result.model_comparison?.[key];
                      if (!m) return null;
                      const isSelected = result.model_used === key;
                      return (
                        <div
                          key={key}
                          className={`p-3.5 rounded-xl border ${
                            isSelected
                              ? 'bg-violet-500/10 border-violet-500/40'
                              : 'bg-navy-950/60 border-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-bold text-white uppercase tracking-wide">
                              {key === 'random_forest' ? 'Random Forest' : 'Gradient Boosting'}
                            </span>
                            <span className="text-xs font-bold text-electric-300">
                              {formatNumber(m.estimated_attendance)} ({Number(m.crowd_percentage).toFixed(1)}%)
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-2 text-[11px] text-slate-400">
                            <div>
                              <span className="block text-[10px]">R²</span>
                              <span className="text-slate-100 font-semibold">{Number(m.r2).toFixed(3)}</span>
                            </div>
                            <div>
                              <span className="block text-[10px]">CV R²</span>
                              <span className="text-slate-100 font-semibold">{Number(m.cv_r2).toFixed(3)}</span>
                            </div>
                            <div>
                              <span className="block text-[10px]">MAE</span>
                              <span className="text-slate-100 font-semibold">{formatNumber(m.mae)}</span>
                            </div>
                            <div>
                              <span className="block text-[10px]">RMSE</span>
                              <span className="text-slate-100 font-semibold">{formatNumber(m.rmse)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </GlassCard>

                <GlassCard className="space-y-3">
                  <h3 className="text-sm font-display font-bold text-white">
                    Top Feature Contributions
                  </h3>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={(result.feature_contributions || []).slice(0, 7)}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 20, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                        <XAxis
                          type="number"
                          stroke="#94a3b8"
                          tick={{ fontSize: 10 }}
                          tickFormatter={(v) => `${Math.round(v * 100)}%`}
                        />
                        <YAxis
                          type="category"
                          dataKey="feature"
                          width={110}
                          stroke="#cbd5e1"
                          tick={{ fontSize: 10 }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            borderColor: 'rgba(56,189,248,0.3)',
                            borderRadius: '10px',
                            fontSize: '12px',
                          }}
                          formatter={(val) => [`${(Number(val) * 100).toFixed(1)}%`, 'Importance']}
                        />
                        <Bar dataKey="importance" radius={[0, 6, 6, 0]}>
                          {(result.feature_contributions || []).slice(0, 7).map((_, i) => (
                            <Cell key={i} fill={i % 2 === 0 ? '#38bdf8' : '#8b5cf6'} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </GlassCard>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Recent Saved Predictions Table */}
      {historyLoading ? (
        <TableSkeleton rows={4} />
      ) : (
        <GlassCard className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-violet-400" />
              <h2 className="text-base font-display font-bold text-white">
                Recent Saved Predictions
              </h2>
            </div>
            <span className="text-xs text-slate-400">{history.length} recent logs</span>
          </div>

          {history.length === 0 ? (
            <p className="text-xs text-slate-400">
              No saved predictions yet. Keep "Save this forecast" checked when running a prediction.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-2.5 pr-3">Event / Venue</th>
                    <th className="pb-2.5 pr-3">District / City</th>
                    <th className="pb-2.5 pr-3">Date & Hour</th>
                    <th className="pb-2.5 pr-3">Model</th>
                    <th className="pb-2.5 pr-3">Predicted</th>
                    <th className="pb-2.5">Level</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {history.map((row) => (
                    <tr key={row.id} className="text-slate-200 hover:bg-slate-800/30">
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-white">
                          {row.event_title || row.event_category}
                        </div>
                        <div className="text-[11px] text-slate-400">{row.venue_name}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        {row.city_name}, {row.district_name}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        {formatDate(row.event_date)} • {formatShortHour(row.time_of_day)}
                      </td>
                      <td className="py-2.5 pr-3 capitalize text-slate-300">
                        {row.model_used.replace('_', ' ')}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold">
                        {formatNumber(row.estimated_attendance)}{' '}
                        <span className="text-slate-400 font-normal">
                          / {formatNumber(row.venue_capacity)}
                        </span>
                      </td>
                      <td className="py-2.5">
                        <CrowdBadge percentage={row.crowd_percentage} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassCard>
      )}
    </div>
  );
}
