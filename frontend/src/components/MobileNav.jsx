import React from 'react';
import { NavLink } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Sparkles, SlidersHorizontal, ShieldCheck, WifiOff } from 'lucide-react';
import { NAV_GROUPS } from '../utils/constants';

export function MobileNav({ isOpen, onClose, onOpenThresholds, backendOnline }) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-navy-950/80 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            className="relative z-10 w-72 max-w-[85vw] h-full flex flex-col bg-navy-900 border-r border-slate-800 shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-4 border-b border-slate-800/80">
              <NavLink to="/" onClick={onClose} className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-electric-400 flex items-center justify-center shadow-glow-purple">
                  <Sparkles className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="text-sm font-display font-bold text-white">NammaCrowd AI</div>
                  <div className="text-[10px] text-slate-400">Karnataka Crowd Predictor</div>
                </div>
              </NavLink>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close navigation menu"
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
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
                          onClick={onClose}
                          className={({ isActive }) =>
                            `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                              isActive
                                ? 'bg-gradient-to-r from-violet-600/25 to-electric-500/15 text-white border border-violet-500/40'
                                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 border border-transparent'
                            }`
                          }
                        >
                          <Icon className="w-4 h-4 text-electric-400 shrink-0" />
                          <span>{item.label}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>

            <div className="p-4 border-t border-slate-800/80 space-y-2.5 bg-navy-950/40">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenThresholds();
                }}
                className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800/70 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition"
              >
                <SlidersHorizontal className="w-4 h-4 text-violet-400" />
                Crowd Thresholds
              </button>

              <div className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-navy-950/70 border border-slate-800 text-[11px]">
                {backendOnline ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300 font-medium">API-Key-Free • Backend Connected</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-amber-300 font-medium">Backend Reconnecting</span>
                  </>
                )}
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
