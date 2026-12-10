import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from '../api/client';

const DEFAULT_THRESHOLDS = [
  { level_name: 'LOW', min_pct: 0, max_pct: 25, color_hex: '#10b981', sort_order: 1 },
  { level_name: 'MODERATE', min_pct: 25.01, max_pct: 50, color_hex: '#38bdf8', sort_order: 2 },
  { level_name: 'HIGH', min_pct: 50.01, max_pct: 75, color_hex: '#f59e0b', sort_order: 3 },
  { level_name: 'VERY HIGH', min_pct: 75.01, max_pct: 100, color_hex: '#f97316', sort_order: 4 },
  { level_name: 'OVER CAPACITY', min_pct: 100.01, max_pct: null, color_hex: '#ef4444', sort_order: 5 },
];

const ThresholdContext = createContext({
  thresholds: DEFAULT_THRESHOLDS,
  loading: false,
  refreshThresholds: async () => {},
  saveThresholds: async () => {},
  classifyPercentage: () => 'MODERATE',
  getLevelColor: () => '#38bdf8',
});

export function ThresholdProvider({ children }) {
  const [thresholds, setThresholds] = useState(DEFAULT_THRESHOLDS);
  const [loading, setLoading] = useState(false);

  const refreshThresholds = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getThresholds();
      if (Array.isArray(data) && data.length > 0) {
        setThresholds(data);
      }
    } catch {
      // Fall back silently to defaults if backend isn't up yet
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshThresholds();
  }, [refreshThresholds]);

  const saveThresholds = useCallback(async (updated) => {
    const data = await api.updateThresholds(updated);
    setThresholds(data);
    return data;
  }, []);

  const classifyPercentage = useCallback(
    (pct) => {
      if (pct === null || pct === undefined || Number.isNaN(Number(pct))) return 'MODERATE';
      const val = Number(pct);
      const sorted = [...thresholds].sort((a, b) => a.sort_order - b.sort_order);
      for (const t of sorted) {
        if (t.max_pct === null || t.max_pct === undefined) {
          if (val >= t.min_pct) return t.level_name;
        } else if (val <= t.max_pct) {
          return t.level_name;
        }
      }
      return sorted[sorted.length - 1]?.level_name || 'OVER CAPACITY';
    },
    [thresholds]
  );

  const getLevelColor = useCallback(
    (levelName) => {
      const found = thresholds.find((t) => t.level_name === levelName);
      return found?.color_hex || '#38bdf8';
    },
    [thresholds]
  );

  return (
    <ThresholdContext.Provider
      value={{
        thresholds,
        loading,
        refreshThresholds,
        saveThresholds,
        classifyPercentage,
        getLevelColor,
      }}
    >
      {children}
    </ThresholdContext.Provider>
  );
}

export function useThresholds() {
  return useContext(ThresholdContext);
}
