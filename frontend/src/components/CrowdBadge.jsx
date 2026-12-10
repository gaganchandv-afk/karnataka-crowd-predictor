import React from 'react';
import { useThresholds } from '../context/ThresholdContext';

const LEVEL_STYLES = {
  LOW: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  MODERATE: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  HIGH: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  'VERY HIGH': 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  'OVER CAPACITY': 'bg-rose-500/20 text-rose-300 border-rose-500/40',
};

export function CrowdBadge({ level, percentage, showDot = true, className = '' }) {
  const { classifyPercentage } = useThresholds();
  const resolvedLevel = level || (percentage !== undefined && percentage !== null ? classifyPercentage(percentage) : 'MODERATE');
  const style = LEVEL_STYLES[resolvedLevel] || LEVEL_STYLES.MODERATE;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${style} ${className}`}
    >
      {showDot && <span className="w-1.5 h-1.5 rounded-full bg-current" />}
      <span>{resolvedLevel}</span>
      {percentage !== undefined && percentage !== null && (
        <span className="opacity-85">({Number(percentage).toFixed(1)}%)</span>
      )}
    </span>
  );
}
