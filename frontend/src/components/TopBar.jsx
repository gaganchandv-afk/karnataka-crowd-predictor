import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, SlidersHorizontal, BrainCircuit, Sparkles } from 'lucide-react';
import { getPageMeta } from '../utils/constants';

export function TopBar({ onOpenMobileNav, onOpenThresholds, backendOnline }) {
  const location = useLocation();
  const meta = getPageMeta(location.pathname);

  return (
    <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-800/70 bg-navy-950/80 backdrop-blur-xl flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-xl bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70 text-slate-200 transition"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 lg:hidden">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-electric-400 flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5 text-white" />
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-display font-semibold text-white truncate">
              {meta.title}
            </span>
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                backendOnline
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                  : 'bg-amber-500/10 text-amber-300 border-amber-500/25'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  backendOnline ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              {backendOnline ? '31 Districts • Open Data' : 'Offline Mode'}
            </span>
          </div>
          <p className="hidden md:block text-[11px] text-slate-400 truncate">{meta.subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenThresholds}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 transition"
          title="Configure Crowd Thresholds"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-violet-400" />
          <span className="hidden sm:inline">Thresholds</span>
        </button>

        <Link
          to="/predict"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-electric-500 hover:from-violet-500 hover:to-electric-400 text-white text-xs font-semibold shadow-glow transition"
        >
          <BrainCircuit className="w-3.5 h-3.5" />
          <span>Predict Crowd</span>
        </Link>
      </div>
    </header>
  );
}
