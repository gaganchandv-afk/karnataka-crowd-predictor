import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, RotateCcw, Save, SlidersHorizontal, CheckCircle2, AlertCircle } from 'lucide-react';
import { useThresholds } from '../context/ThresholdContext';
import { DEFAULT_THRESHOLDS } from '../utils/constants';
import { CrowdBadge } from './CrowdBadge';

export function ThresholdModal({ isOpen, onClose }) {
  const { thresholds, saveThresholds } = useThresholds();
  const [draft, setDraft] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (isOpen) {
      const sorted = [...(thresholds?.length ? thresholds : DEFAULT_THRESHOLDS)]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((t) => ({
          level_name: t.level_name,
          min_pct: t.min_pct,
          max_pct: t.max_pct,
          color_hex: t.color_hex || '#38bdf8',
          sort_order: t.sort_order,
        }));
      setDraft(sorted);
      setError('');
      setSuccess('');
    }
  }, [isOpen, thresholds]);

  const handleFieldChange = (index, field, value) => {
    setError('');
    setSuccess('');
    setDraft((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (field === 'color_hex') {
          return { ...item, color_hex: value };
        }
        if (field === 'max_pct' && value === '') {
          return { ...item, max_pct: null };
        }
        const parsed = Number(value);
        return { ...item, [field]: Number.isNaN(parsed) ? 0 : parsed };
      })
    );
  };

  const validateDraft = (items) => {
    for (let i = 0; i < items.length; i += 1) {
      const curr = items[i];
      if (curr.min_pct < 0) {
        return `${curr.level_name}: Minimum percentage cannot be negative.`;
      }
      if (curr.max_pct !== null && curr.max_pct !== undefined && curr.max_pct <= curr.min_pct) {
        return `${curr.level_name}: Max percentage must be greater than min percentage.`;
      }
      if (i > 0) {
        const prev = items[i - 1];
        if (prev.max_pct === null || prev.max_pct === undefined) {
          return `${prev.level_name} cannot be open-ended before ${curr.level_name}.`;
        }
        if (curr.min_pct < prev.max_pct) {
          return `${curr.level_name} min (${curr.min_pct}%) overlaps ${prev.level_name} max (${prev.max_pct}%).`;
        }
      }
    }
    return '';
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const validationErr = validateDraft(draft);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const payload = draft.map((t, idx) => ({
        level_name: t.level_name,
        min_pct: Number(t.min_pct),
        max_pct: t.max_pct === null || t.max_pct === '' ? null : Number(t.max_pct),
        color_hex: t.color_hex,
        sort_order: t.sort_order || idx + 1,
      }));
      await saveThresholds(payload);
      setSuccess('Crowd level thresholds updated across all analytics & predictions.');
    } catch (err) {
      setError(err.message || 'Failed to save thresholds.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const defaults = DEFAULT_THRESHOLDS.map((t) => ({ ...t }));
    setDraft(defaults);
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await saveThresholds(defaults);
      setSuccess('Restored default Karnataka crowd thresholds.');
    } catch (err) {
      setError(err.message || 'Reset locally, but failed to persist to backend.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-navy-950/80 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
            transition={{ duration: 0.2 }}
            className="relative z-10 w-full max-w-2xl glass-card rounded-2xl border border-slate-700/60 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800/80 bg-navy-900/60">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-violet-500/20 text-violet-300 border border-violet-500/30">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-display font-bold text-white">Crowd Level Thresholds</h2>
                  <p className="text-xs text-slate-400">
                    Customize venue capacity % bands used across badges, maps & ML forecasts
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close thresholds modal"
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/70 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="space-y-3">
                {draft.map((item, idx) => {
                  const isLast = item.level_name === 'OVER CAPACITY' || idx === draft.length - 1;
                  return (
                    <div
                      key={item.level_name}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center p-3.5 rounded-xl bg-navy-900/70 border border-slate-800/80"
                    >
                      <div className="sm:col-span-4 flex items-center gap-2.5">
                        <input
                          type="color"
                          value={item.color_hex}
                          onChange={(e) => handleFieldChange(idx, 'color_hex', e.target.value)}
                          title={`Color for ${item.level_name}`}
                          className="w-8 h-8 rounded-lg bg-transparent border border-slate-700 cursor-pointer shrink-0"
                        />
                        <CrowdBadge level={item.level_name} />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                          Min %
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.min_pct}
                          onChange={(e) => handleFieldChange(idx, 'min_pct', e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-navy-950/90 border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-electric-400"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                          Max % {isLast ? '(Open-ended)' : ''}
                        </label>
                        {isLast ? (
                          <div className="px-3 py-1.5 rounded-lg bg-navy-950/50 border border-slate-800 text-sm text-slate-400">
                            No upper limit (∞)
                          </div>
                        ) : (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.max_pct ?? ''}
                            onChange={(e) => handleFieldChange(idx, 'max_pct', e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg bg-navy-950/90 border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-electric-400"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {error && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {success && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  <span>{success}</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 text-xs font-semibold border border-slate-700 transition disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset to Defaults
                </button>

                <div className="flex items-center gap-2.5 justify-end">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800/70 transition"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-electric-500 hover:from-violet-500 hover:to-electric-400 text-white text-xs font-semibold shadow-glow-purple transition disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save Thresholds'}
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
