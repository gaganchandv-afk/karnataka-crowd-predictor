import React from 'react';
import { NavLink } from 'react-router-dom';
import { Sparkles, SlidersHorizontal, ShieldCheck, WifiOff, RefreshCw } from 'lucide-react';
import { NAV_GROUPS } from '../utils/constants';

export function Sidebar({ onOpenThresholds, backendOnline, checkingHealth, onCheckHealth }) {
  return (
    <aside className="hidden lg:flex lg:flex-col w-72 shrink-0 h-screen sticky top-0 border-r border-slate-800/80 bg-navy-900/75 backdrop-blur-xl">
      {/* Branding */}
      <div className="px-5 py-5 border-b border-slate-800/70">
        <NavLink to="/" className="flex items-center gap-3 group">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 via-violet-600 to-electric-400 flex items-center justify-center shadow-glow-purple shrink-0">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-base font-display font-bold tracking-tight text-white group-hover:text-electric-400 transition">
                NammaCrowd AI
              </span>
              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-electric-400/15 text-electric-300 border border-electric-400/30">
                KA
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate">Karnataka Event Crowd Predictor</p>
          </div>
        </NavLink>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-3 mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
              {group.label}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/'}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                        isActive
                          ? 'bg-gradient-to-r from-violet-600/25 to-electric-500/15 text-white border border-violet-500/40 shadow-glow-purple'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/50 border border-transparent'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-electric-400' : 'text-slate-400'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Actions & Status */}
      <div className="p-4 border-t border-slate-800/70 space-y-3 bg-navy-950/40">
        <button
          type="button"
          onClick={onOpenThresholds}
          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/70 hover:border-violet-500/40 text-xs font-semibold text-slate-200 transition"
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-violet-400" />
            Crowd Thresholds
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300">
            Configure
          </span>
        </button>

        <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-navy-900/90 border border-slate-800/80">
          <div className="flex items-center gap-2 min-w-0">
            {backendOnline ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="text-[11px] text-emerald-300 font-medium truncate">
                  API-Key-Free • Live
                </span>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="text-[11px] text-amber-300 font-medium truncate">
                  Backend Offline
                </span>
              </>
            )}
          </div>
          {onCheckHealth && (
            <button
              type="button"
              onClick={onCheckHealth}
              title="Re-check FastAPI backend status"
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <RefreshCw className={`w-3 h-3 ${checkingHealth ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
