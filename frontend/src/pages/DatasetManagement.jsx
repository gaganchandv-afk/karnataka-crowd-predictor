import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Cpu,
  RefreshCw,
  Upload,
  Download,
  Plus,
  Building2,
  Trash2,
  Search,
  HelpCircle,
  ShieldAlert,
  CheckCircle2,
  X,
  ChevronLeft,
  ChevronRight,
  Database,
  Loader2,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassCard } from '../components/GlassCard';
import { PageHeader } from '../components/PageHeader';
import { CrowdBadge } from '../components/CrowdBadge';
import { PanelSkeleton, TableSkeleton } from '../components/SkeletonLoader';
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

const VENUE_TYPES = [
  'Public Ground',
  'Stadium',
  'Exhibition Centre',
  'Auditorium',
  'Temple Complex',
  'Palace / Heritage',
  'College Campus',
  'Park / Lakefront',
];

const DATA_SOURCE_BADGES = {
  real_historical: {
    label: 'Real Historical',
    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  },
  manual_observation: {
    label: 'Manual Observation',
    cls: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  },
  synthetic_demo: {
    label: 'Synthetic Demo',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
};

const PAGE_SIZE = 15;

function DataSourceBadge({ source }) {
  const meta = DATA_SOURCE_BADGES[source] || {
    label: source || 'Unknown',
    cls: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.cls}`}
    >
      {meta.label}
    </span>
  );
}

export default function DatasetManagement() {
  const fileInputRef = useRef(null);

  // Core data states
  const [mlStatus, setMlStatus] = useState(null);
  const [recordsRaw, setRecordsRaw] = useState([]);
  const [serverTotal, setServerTotal] = useState(null);
  const [districts, setDistricts] = useState([]);
  const [cities, setCities] = useState([]);
  const [venues, setVenues] = useState([]);

  // Filters & Pagination
  const [dataSourceFilter, setDataSourceFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  // Loading & Feedback states
  const [loading, setLoading] = useState(true);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [training, setTraining] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const [showCsvHelper, setShowCsvHelper] = useState(false);

  // Modals
  const [showObsModal, setShowObsModal] = useState(false);
  const [showVenueModal, setShowVenueModal] = useState(false);

  // Add Observation Form State
  const [obsForm, setObsForm] = useState({
    venue_id: '',
    district_name: '',
    city_name: '',
    venue_name: '',
    event_category: 'Festivals',
    venue_capacity: 5000,
    event_date: new Date().toISOString().slice(0, 10),
    time_of_day: 18,
    event_duration_hours: 3,
    actual_attendance: 2500,
    data_source: 'manual_observation',
    notes: '',
  });
  const [submittingObs, setSubmittingObs] = useState(false);

  // Add Custom Venue Form State
  const [venueForm, setVenueForm] = useState({
    district_id: '',
    city_id: '',
    name: '',
    address: '',
    capacity: 5000,
    venue_type: 'Public Ground',
    latitude: '12.9716',
    longitude: '77.5946',
  });
  const [submittingVenue, setSubmittingVenue] = useState(false);

  const pushToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  };

  // Load initial reference metadata + ML status
  const loadReferenceAndMl = useCallback(async () => {
    try {
      const [mlRes, distRes, cityRes, venueRes] = await Promise.all([
        api.getMlStatus(),
        api.getDistricts(),
        api.getCities(),
        api.getVenues(),
      ]);
      setMlStatus(mlRes);
      setDistricts(Array.isArray(distRes) ? distRes : distRes?.districts || distRes?.items || []);
      setCities(Array.isArray(cityRes) ? cityRes : cityRes?.cities || cityRes?.items || []);
      setVenues(Array.isArray(venueRes) ? venueRes : venueRes?.venues || venueRes?.items || []);
    } catch (err) {
      setError(err.message || 'Failed to load ML status and Karnataka metadata.');
    }
  }, []);

  const loadRecords = useCallback(async () => {
    setRecordsLoading(true);
    setError('');
    try {
      const res = await api.getDatasetRecords({
        data_source: dataSourceFilter || undefined,
        category: categoryFilter || undefined,
        search: searchQuery.trim() || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      if (Array.isArray(res)) {
        setRecordsRaw(res);
        setServerTotal(null);
      } else {
        const items = res?.records || res?.items || res?.data || [];
        setRecordsRaw(items);
        setServerTotal(
          res?.total !== undefined ? Number(res.total) : items.length
        );
      }
    } catch (err) {
      setError(err.message || 'Failed to load dataset records.');
    } finally {
      setRecordsLoading(false);
    }
  }, [dataSourceFilter, categoryFilter, searchQuery, page]);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    Promise.all([loadReferenceAndMl(), loadRecords()]).finally(() => {
      if (mounted) setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, [loadReferenceAndMl, loadRecords]);

  // Client-side fallback filtering/pagination if backend returns unpaginated array
  const { displayedRecords, totalCount, totalPages } = useMemo(() => {
    if (serverTotal !== null) {
      const pages = Math.max(1, Math.ceil(serverTotal / PAGE_SIZE));
      return {
        displayedRecords: recordsRaw,
        totalCount: serverTotal,
        totalPages: pages,
      };
    }

    const q = searchQuery.trim().toLowerCase();
    const filtered = recordsRaw.filter((r) => {
      if (dataSourceFilter && r.data_source !== dataSourceFilter) return false;
      if (categoryFilter && r.event_category !== categoryFilter) return false;
      if (q) {
        const hay = `${r.venue_name} ${r.city_name} ${r.district_name} ${r.event_category} ${r.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const safePage = Math.min(page, pages);
    const start = (safePage - 1) * PAGE_SIZE;
    return {
      displayedRecords: filtered.slice(start, start + PAGE_SIZE),
      totalCount: filtered.length,
      totalPages: pages,
    };
  }, [recordsRaw, serverTotal, dataSourceFilter, categoryFilter, searchQuery, page]);

  // ML Metrics parsing
  const mlSummary = useMemo(() => {
    const models = mlStatus?.models || mlStatus?.metrics || {};
    const rf = models.random_forest || null;
    const gb = models.gradient_boosting || null;
    const ds = mlStatus?.data_sufficiency || mlStatus?.dataset_summary || {};
    const total = Number(ds.total_records ?? mlStatus?.training_samples ?? 0);
    const real = Number(ds.real_historical_count ?? mlStatus?.real_samples ?? 0);
    const manual = Number(ds.manual_observation_count ?? mlStatus?.manual_samples ?? 0);
    const synthetic = Number(ds.synthetic_demo_count ?? mlStatus?.synthetic_samples ?? 0);
    const isLimited =
      ds.is_limited_real_data !== undefined ? ds.is_limited_real_data : real + manual < 50;
    const warning =
      ds.warning_message ||
      'Real + manual observation count is currently modest compared to synthetic demo records. Add real field observations or import CSV benchmarks before retraining.';

    return { rf, gb, total, real, manual, synthetic, isLimited, warning };
  }, [mlStatus]);

  // Handlers
  const handleTrainModels = async () => {
    setTraining(true);
    try {
      const res = await api.trainMlModels();
      await loadReferenceAndMl();
      pushToast(
        'success',
        res?.message || 'Random Forest & Gradient Boosting models retrained successfully!'
      );
    } catch (err) {
      pushToast('error', err.message || 'Model retraining failed.');
    } finally {
      setTraining(false);
    }
  };

  const handleCsvSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const res = await api.importCsv(file);
      const inserted = res?.imported_count ?? res?.inserted ?? res?.count ?? '';
      pushToast(
        'success',
        `CSV imported successfully${inserted !== '' ? ` (${inserted} records added)` : ''}.`
      );
      setPage(1);
      await Promise.all([loadRecords(), loadReferenceAndMl()]);
    } catch (err) {
      pushToast('error', err.message || 'CSV import failed. Check required column headers.');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handleDeleteRecord = async (id) => {
    if (!window.confirm('Delete this historical attendance record?')) return;
    setDeletingId(id);
    try {
      await api.deleteDatasetRecord(id);
      pushToast('success', 'Historical record deleted.');
      await Promise.all([loadRecords(), loadReferenceAndMl()]);
    } catch (err) {
      pushToast('error', err.message || 'Failed to delete record.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleObsVenuePick = (venueIdVal) => {
    const v = venues.find((item) => String(item.id) === String(venueIdVal));
    if (v) {
      setObsForm((prev) => ({
        ...prev,
        venue_id: String(v.id),
        venue_name: v.name,
        city_name: v.city_name || '',
        district_name: v.district_name || '',
        venue_capacity: Number(v.capacity) || prev.venue_capacity,
      }));
    } else {
      setObsForm((prev) => ({ ...prev, venue_id: '' }));
    }
  };

  const handleCreateObservation = async (e) => {
    e.preventDefault();
    setSubmittingObs(true);
    try {
      const payload = {
        venue_id: obsForm.venue_id ? Number(obsForm.venue_id) : null,
        city_name: obsForm.city_name.trim(),
        district_name: obsForm.district_name.trim(),
        venue_name: obsForm.venue_name.trim(),
        event_category: obsForm.event_category,
        venue_capacity: Number(obsForm.venue_capacity),
        event_date: obsForm.event_date,
        time_of_day: Number(obsForm.time_of_day),
        event_duration_hours: Number(obsForm.event_duration_hours),
        actual_attendance: Number(obsForm.actual_attendance),
        data_source: obsForm.data_source,
        notes: obsForm.notes.trim() || null,
      };
      await api.addDatasetRecord(payload);
      setShowObsModal(false);
      pushToast('success', 'Observation record added to dataset. Retrain ML models to include it.');
      setPage(1);
      await Promise.all([loadRecords(), loadReferenceAndMl()]);
    } catch (err) {
      pushToast('error', err.message || 'Could not save observation record.');
    } finally {
      setSubmittingObs(false);
    }
  };

  const modalCities = useMemo(() => {
    if (!venueForm.district_id) return cities;
    return cities.filter((c) => String(c.district_id) === String(venueForm.district_id));
  }, [cities, venueForm.district_id]);

  const handleVenueDistrictChange = (dId) => {
    const firstCity = cities.find((c) => String(c.district_id) === String(dId));
    const dist = districts.find((d) => String(d.id) === String(dId));
    setVenueForm((prev) => ({
      ...prev,
      district_id: dId,
      city_id: firstCity ? String(firstCity.id) : '',
      latitude: firstCity?.latitude
        ? String(firstCity.latitude)
        : dist?.latitude
        ? String(dist.latitude)
        : prev.latitude,
      longitude: firstCity?.longitude
        ? String(firstCity.longitude)
        : dist?.longitude
        ? String(dist.longitude)
        : prev.longitude,
    }));
  };

  const handleVenueCityChange = (cId) => {
    const cityObj = cities.find((c) => String(c.id) === String(cId));
    setVenueForm((prev) => ({
      ...prev,
      city_id: cId,
      latitude: cityObj?.latitude ? String(cityObj.latitude) : prev.latitude,
      longitude: cityObj?.longitude ? String(cityObj.longitude) : prev.longitude,
    }));
  };

  const handleCreateVenue = async (e) => {
    e.preventDefault();
    if (!venueForm.city_id) {
      pushToast('error', 'Please select a District and City.');
      return;
    }
    setSubmittingVenue(true);
    try {
      await api.createVenue({
        city_id: Number(venueForm.city_id),
        district_id: venueForm.district_id ? Number(venueForm.district_id) : null,
        name: venueForm.name.trim(),
        address: venueForm.address.trim(),
        capacity: Number(venueForm.capacity),
        venue_type: venueForm.venue_type,
        latitude: Number(venueForm.latitude),
        longitude: Number(venueForm.longitude),
        is_verified: false,
      });
      setShowVenueModal(false);
      setVenueForm((prev) => ({ ...prev, name: '', address: '' }));
      pushToast('success', 'Custom Karnataka venue created successfully!');
      await loadReferenceAndMl();
    } catch (err) {
      pushToast('error', err.message || 'Failed to create venue.');
    } finally {
      setSubmittingVenue(false);
    }
  };

  const obsPreviewPct =
    Number(obsForm.venue_capacity) > 0
      ? (Number(obsForm.actual_attendance) / Number(obsForm.venue_capacity)) * 100
      : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dataset & ML Engine Management"
        subtitle="Inspect training provenance, import/export CSV benchmarks, add field observations or custom Karnataka venues, and retrain Scikit-learn models."
        badge="MLOps & Provenance"
      />

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className={`rounded-xl px-4 py-3 border text-xs font-medium flex items-center justify-between gap-3 ${
              toast.type === 'success'
                ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/70 border-rose-500/40 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{toast.message}</span>
            </div>
            <button type="button" onClick={() => setToast(null)} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {error && <ErrorState title="Dataset / ML Error" message={error} onRetry={() => { loadReferenceAndMl(); loadRecords(); }} />}

      {/* Top Section: ML Engine Status & Retraining */}
      {loading ? (
        <PanelSkeleton height="h-64" />
      ) : (
        <GlassCard delay={0.04}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-700/70">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-violet-500/15 text-violet-400 shrink-0">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-lg text-white">
                  Scikit-Learn ML Engine Status
                </h2>
                <p className="text-xs text-slate-400">
                  Live comparison between Random Forest Regressor &amp; Gradient Boosting Regressor
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={training}
              onClick={handleTrainModels}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-electric-500 to-violet-500 hover:opacity-95 disabled:opacity-60 text-white text-xs font-bold shadow-glow transition shrink-0"
            >
              {training ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Retraining Models...
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  Retrain ML Models
                </>
              )}
            </button>
          </div>

          {mlSummary.isLimited && (
            <div className="mt-4 p-3.5 rounded-xl bg-amber-950/25 border border-amber-500/35 flex items-start gap-3 text-xs">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-200">Data Sufficiency Advisory</p>
                <p className="text-slate-300 mt-0.5">{mlSummary.warning}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
            {[
              { title: 'Random Forest Regressor', metrics: mlSummary.rf, accent: 'border-emerald-500/30' },
              { title: 'Gradient Boosting Regressor', metrics: mlSummary.gb, accent: 'border-violet-500/30' },
            ].map((model) => (
              <div
                key={model.title}
                className={`p-4 rounded-xl bg-navy-900/80 border ${model.accent} space-y-3`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-white">{model.title}</h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-300">
                    {model.metrics ? 'Ready' : 'Untrained'}
                  </span>
                </div>
                {model.metrics ? (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2 rounded-lg bg-slate-900/90">
                      <span className="text-[10px] text-slate-400 block">MAE</span>
                      <span className="font-bold text-white">
                        {Number(model.metrics.mae ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/90">
                      <span className="text-[10px] text-slate-400 block">RMSE</span>
                      <span className="font-bold text-white">
                        {Number(model.metrics.rmse ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/90">
                      <span className="text-[10px] text-slate-400 block">Test R²</span>
                      <span className="font-bold text-electric-400">
                        {Number(model.metrics.r2 ?? 0).toFixed(3)}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/90">
                      <span className="text-[10px] text-slate-400 block">CV R²</span>
                      <span className="font-bold text-violet-300">
                        {Number(model.metrics.cv_r2 ?? 0).toFixed(3)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">Click Retrain ML Models to compute metrics.</p>
                )}
              </div>
            ))}

            {/* Sample Breakdown by data_source */}
            <div className="p-4 rounded-xl bg-navy-900/80 border border-slate-700/70 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-electric-400" />
                  Training Corpus Breakdown
                </h3>
                <span className="text-xs font-bold text-white">{mlSummary.total} rows</span>
              </div>
              <div className="space-y-2 text-xs pt-1">
                <div className="flex items-center justify-between">
                  <DataSourceBadge source="real_historical" />
                  <span className="font-bold text-white">{mlSummary.real}</span>
                </div>
                <div className="flex items-center justify-between">
                  <DataSourceBadge source="manual_observation" />
                  <span className="font-bold text-white">{mlSummary.manual}</span>
                </div>
                <div className="flex items-center justify-between">
                  <DataSourceBadge source="synthetic_demo" />
                  <span className="font-bold text-white">{mlSummary.synthetic}</span>
                </div>
              </div>
            </div>
          </div>
        </GlassCard>
      )}

      {/* Data Tools & Filter Bar */}
      <GlassCard className="p-4 space-y-4" delay={0.08}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowObsModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-electric-500/20 hover:bg-electric-500/30 text-electric-200 border border-electric-400/40 text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              Add Observation Record
            </button>

            <button
              type="button"
              onClick={() => setShowVenueModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-400/40 text-xs font-semibold transition"
            >
              <Building2 className="w-4 h-4" />
              Add Custom Venue
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowCsvHelper((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs text-slate-300 hover:text-white transition"
                title="Show required CSV columns"
              >
                <HelpCircle className="w-4 h-4 text-electric-400" />
                CSV Format
              </button>
              {showCsvHelper && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 p-3.5 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl z-30 text-[11px] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">Required CSV Columns</span>
                    <button
                      type="button"
                      onClick={() => setShowCsvHelper(false)}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <code className="block p-2 rounded-lg bg-navy-950 text-sky-300 break-all leading-relaxed">
                    city_name,district_name,venue_name,event_category,venue_capacity,event_date,time_of_day,event_duration_hours,actual_attendance,data_source,notes
                  </code>
                  <p className="text-slate-400">
                    Use <code className="text-emerald-300">real_historical</code> or{' '}
                    <code className="text-sky-300">manual_observation</code> for{' '}
                    <code>data_source</code>, and <code>YYYY-MM-DD</code> for <code>event_date</code>.
                  </p>
                </div>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvSelect}
              className="hidden"
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-500/35 text-xs font-semibold transition disabled:opacity-60"
            >
              {importing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              Import CSV
            </button>

            <a
              href={api.getExportCsvUrl()}
              download="karnataka_crowd_dataset.csv"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-navy-900/90 hover:bg-navy-800 text-slate-200 border border-slate-700/70 text-xs font-semibold transition"
            >
              <Download className="w-4 h-4 text-electric-400" />
              Export CSV
            </a>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search venue, city, district, notes..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-electric-400"
            />
          </div>

          <select
            value={dataSourceFilter}
            onChange={(e) => {
              setDataSourceFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 rounded-xl bg-navy-900/90 border border-slate-700/70 text-xs text-slate-100 focus:outline-none focus:border-electric-400"
          >
            <option value="">All Data Sources</option>
            <option value="real_historical">Real Historical</option>
            <option value="manual_observation">Manual Observation</option>
            <option value="synthetic_demo">Synthetic Demo</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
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
      </GlassCard>

      {/* Paginated Historical Records Table */}
      {recordsLoading && recordsRaw.length === 0 ? (
        <TableSkeleton rows={8} />
      ) : (
        <GlassCard delay={0.12}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display font-bold text-base text-white">
              Historical Attendance Dataset ({totalCount.toLocaleString('en-IN')} records)
            </h2>
            <span className="text-xs text-slate-400">
              Page {page} of {totalPages}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-700/70 text-slate-400 uppercase text-[11px]">
                  <th className="py-2.5 pr-3">Source</th>
                  <th className="py-2.5 px-3">Venue</th>
                  <th className="py-2.5 px-3">City / District</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Date &amp; Hour</th>
                  <th className="py-2.5 px-3 text-right">Attendance / Cap</th>
                  <th className="py-2.5 px-3">Crowd %</th>
                  <th className="py-2.5 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {displayedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      No historical records match your current filters.
                    </td>
                  </tr>
                ) : (
                  displayedRecords.map((rec) => {
                    const pct =
                      rec.crowd_percentage !== undefined && rec.crowd_percentage !== null
                        ? Number(rec.crowd_percentage)
                        : rec.venue_capacity > 0
                        ? (Number(rec.actual_attendance) / Number(rec.venue_capacity)) * 100
                        : 0;
                    return (
                      <tr key={rec.id} className="hover:bg-navy-800/40 transition">
                        <td className="py-3 pr-3 whitespace-nowrap">
                          <DataSourceBadge source={rec.data_source} />
                        </td>
                        <td className="py-3 px-3 font-semibold text-white max-w-[200px] truncate">
                          {rec.venue_name}
                        </td>
                        <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                          {rec.city_name}
                          <span className="text-slate-500"> · {rec.district_name}</span>
                        </td>
                        <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                          {rec.event_category}
                        </td>
                        <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                          {rec.event_date} · {String(rec.time_of_day ?? 0).padStart(2, '0')}:00
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap text-slate-200">
                          <strong className="text-white">
                            {Number(rec.actual_attendance ?? 0).toLocaleString('en-IN')}
                          </strong>{' '}
                          <span className="text-slate-400">
                            / {Number(rec.venue_capacity ?? 0).toLocaleString('en-IN')}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <CrowdBadge percentage={pct} showDot={false} />
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <button
                            type="button"
                            disabled={deletingId === rec.id}
                            onClick={() => handleDeleteRecord(rec.id)}
                            title="Delete record"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition disabled:opacity-50"
                          >
                            {deletingId === rec.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-800/80 text-xs">
            <span className="text-slate-400">
              Showing {displayedRecords.length} of {totalCount.toLocaleString('en-IN')} records
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-700/70 text-slate-200 hover:bg-navy-800 disabled:opacity-40 transition"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <span className="px-2 font-semibold text-slate-200">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-navy-900 border border-slate-700/70 text-slate-200 hover:bg-navy-800 disabled:opacity-40 transition"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </GlassCard>
      )}

      {/* Modal 1: Add Observation Record */}
      <AnimatePresence>
        {showObsModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="glass-card rounded-2xl p-6 w-full max-w-xl max-h-[90vh] overflow-y-auto border border-slate-700/80 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-700/70 mb-4">
                <div>
                  <h3 className="font-display font-bold text-base text-white">
                    Log Historical Observation Record
                  </h3>
                  <p className="text-xs text-slate-400">
                    Contribute field attendance data for ML retraining
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowObsModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateObservation} className="space-y-3.5 text-xs">
                <div>
                  <label className="block text-slate-300 mb-1">Quick-Fill Existing Venue (Optional)</label>
                  <select
                    value={obsForm.venue_id}
                    onChange={(e) => handleObsVenuePick(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                  >
                    <option value="">-- Enter custom venue details below --</option>
                    {venues.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.city_name}, {v.district_name})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 mb-1">District Name *</label>
                    <input
                      required
                      minLength={2}
                      value={obsForm.district_name}
                      onChange={(e) => setObsForm((p) => ({ ...p, district_name: e.target.value }))}
                      placeholder="e.g., Bengaluru Urban"
                      className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">City / Town Name *</label>
                    <input
                      required
                      minLength={2}
                      value={obsForm.city_name}
                      onChange={(e) => setObsForm((p) => ({ ...p, city_name: e.target.value }))}
                      placeholder="e.g., Bengaluru"
                      className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 mb-1">Venue Name *</label>
                    <input
                      required
                      minLength={2}
                      value={obsForm.venue_name}
                      onChange={(e) => setObsForm((p) => ({ ...p, venue_name: e.target.value }))}
                      placeholder="e.g., Palace Grounds"
                      className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Event Category *</label>
                    <select
                      value={obsForm.event_category}
                      onChange={(e) => setObsForm((p) => ({ ...p, event_category: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    >
                      {EVENT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-slate-300 mb-1">Event Date *</label>
                    <input
                      required
                      type="date"
                      value={obsForm.event_date}
                      onChange={(e) => setObsForm((p) => ({ ...p, event_date: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Hour (0–23)</label>
                    <input
                      required
                      type="number"
                      min={0}
                      max={23}
                      value={obsForm.time_of_day}
                      onChange={(e) => setObsForm((p) => ({ ...p, time_of_day: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Duration (hrs)</label>
                    <input
                      required
                      type="number"
                      step="0.5"
                      min={0.5}
                      max={24}
                      value={obsForm.event_duration_hours}
                      onChange={(e) =>
                        setObsForm((p) => ({ ...p, event_duration_hours: e.target.value }))
                      }
                      className="w-full px-2.5 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Source Tag</label>
                    <select
                      value={obsForm.data_source}
                      onChange={(e) => setObsForm((p) => ({ ...p, data_source: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    >
                      <option value="manual_observation">Manual Observation</option>
                      <option value="real_historical">Real Historical</option>
                      <option value="synthetic_demo">Synthetic Demo</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 mb-1">Venue Capacity *</label>
                    <input
                      required
                      type="number"
                      min={50}
                      max={2000000}
                      value={obsForm.venue_capacity}
                      onChange={(e) => setObsForm((p) => ({ ...p, venue_capacity: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Actual Attendance *</label>
                    <input
                      required
                      type="number"
                      min={0}
                      max={3000000}
                      value={obsForm.actual_attendance}
                      onChange={(e) =>
                        setObsForm((p) => ({ ...p, actual_attendance: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-navy-900/90 border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400">Calculated Crowd Classification Preview:</span>
                  <CrowdBadge percentage={obsPreviewPct} />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1">Observation Notes (Optional)</label>
                  <input
                    maxLength={300}
                    value={obsForm.notes}
                    onChange={(e) => setObsForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="e.g., Gate count at 18:30 IST, rain delayed arrival..."
                    className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowObsModal(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingObs}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-electric-500 to-violet-500 text-white font-semibold disabled:opacity-60"
                  >
                    {submittingObs && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Save Observation
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal 2: Add Custom Venue */}
      <AnimatePresence>
        {showVenueModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="glass-card rounded-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto border border-slate-700/80 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-700/70 mb-4">
                <div>
                  <h3 className="font-display font-bold text-base text-white">
                    Add Custom Karnataka Venue
                  </h3>
                  <p className="text-xs text-slate-400">
                    Supports any of the 31 districts &amp; cities across Karnataka
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowVenueModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateVenue} className="space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 mb-1">District (31) *</label>
                    <select
                      required
                      value={venueForm.district_id}
                      onChange={(e) => handleVenueDistrictChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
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
                    <label className="block text-slate-300 mb-1">City / Town *</label>
                    <select
                      required
                      value={venueForm.city_id}
                      onChange={(e) => handleVenueCityChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    >
                      <option value="">Select City</option>
                      {modalCities.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-300 mb-1">Venue Name *</label>
                  <input
                    required
                    minLength={2}
                    value={venueForm.name}
                    onChange={(e) => setVenueForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g., Kuvempu Rangamandira"
                    className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1">Address / Landmark</label>
                  <input
                    value={venueForm.address}
                    onChange={(e) => setVenueForm((p) => ({ ...p, address: e.target.value }))}
                    placeholder="e.g., MG Road, Shivamogga"
                    className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 mb-1">Venue Type</label>
                    <select
                      value={venueForm.venue_type}
                      onChange={(e) => setVenueForm((p) => ({ ...p, venue_type: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    >
                      {VENUE_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Authorized Capacity *</label>
                    <input
                      required
                      type="number"
                      min={50}
                      max={2000000}
                      value={venueForm.capacity}
                      onChange={(e) => setVenueForm((p) => ({ ...p, capacity: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 mb-1">Latitude *</label>
                    <input
                      required
                      type="number"
                      step="any"
                      min={-90}
                      max={90}
                      value={venueForm.latitude}
                      onChange={(e) => setVenueForm((p) => ({ ...p, latitude: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Longitude *</label>
                    <input
                      required
                      type="number"
                      step="any"
                      min={-180}
                      max={180}
                      value={venueForm.longitude}
                      onChange={(e) => setVenueForm((p) => ({ ...p, longitude: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-navy-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowVenueModal(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingVenue}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-electric-500 to-violet-500 text-white font-semibold disabled:opacity-60"
                  >
                    {submittingVenue && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Create Venue
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
