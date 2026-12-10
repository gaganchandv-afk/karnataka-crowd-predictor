import React from 'react';

export function CardSkeleton({ count = 4 }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="glass-card rounded-2xl p-5 animate-pulse space-y-3">
          <div className="h-3 w-24 bg-slate-700/60 rounded" />
          <div className="h-8 w-32 bg-slate-700/80 rounded" />
          <div className="h-3 w-40 bg-slate-800/80 rounded" />
        </div>
      ))}
    </div>
  );
}

export function PanelSkeleton({ height = 'h-72' }) {
  return (
    <div className={`glass-card rounded-2xl p-5 animate-pulse ${height} flex flex-col justify-between`}>
      <div className="h-4 w-44 bg-slate-700/60 rounded" />
      <div className="flex-1 my-4 bg-slate-800/50 rounded-xl" />
      <div className="h-3 w-32 bg-slate-700/50 rounded" />
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="glass-card rounded-2xl p-5 animate-pulse space-y-3">
      <div className="h-4 w-48 bg-slate-700/70 rounded mb-4" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 w-full bg-slate-800/60 rounded-lg" />
      ))}
    </div>
  );
}
