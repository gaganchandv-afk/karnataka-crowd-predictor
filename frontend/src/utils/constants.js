import {
  LayoutDashboard,
  Compass,
  BrainCircuit,
  MapPin,
  BarChart3,
  Clock,
  Database,
  Info,
} from 'lucide-react';

export const EVENT_CATEGORIES = [
  'Festivals',
  'Concerts',
  'Sports events',
  'College festivals',
  'Exhibitions',
  'Religious gatherings',
  'Tourist attractions',
  'Public events',
];

export const CROWD_LEVELS = ['LOW', 'MODERATE', 'HIGH', 'VERY HIGH', 'OVER CAPACITY'];

export const DEFAULT_THRESHOLDS = [
  { level_name: 'LOW', min_pct: 0, max_pct: 25, color_hex: '#10b981', sort_order: 1 },
  { level_name: 'MODERATE', min_pct: 25.01, max_pct: 50, color_hex: '#38bdf8', sort_order: 2 },
  { level_name: 'HIGH', min_pct: 50.01, max_pct: 75, color_hex: '#f59e0b', sort_order: 3 },
  { level_name: 'VERY HIGH', min_pct: 75.01, max_pct: 100, color_hex: '#f97316', sort_order: 4 },
  { level_name: 'OVER CAPACITY', min_pct: 100.01, max_pct: null, color_hex: '#ef4444', sort_order: 5 },
];

export const NAV_GROUPS = [
  {
    label: 'Command Center',
    items: [
      { path: '/', label: 'Home Dashboard', icon: LayoutDashboard, description: 'Statewide overview & KPIs' },
      { path: '/events', label: 'Event Explorer', icon: Compass, description: 'Browse & add Karnataka events' },
      { path: '/predict', label: 'Crowd Prediction', icon: BrainCircuit, description: 'ML prediction studio' },
    ],
  },
  {
    label: 'Spatial & Analytics',
    items: [
      { path: '/map', label: 'Karnataka Crowd Map', icon: MapPin, description: '31 districts & venues map' },
      { path: '/analytics', label: 'Historical Analytics', icon: BarChart3, description: 'Trends & category insights' },
      { path: '/peak-hours', label: 'Peak Hour Analysis', icon: Clock, description: '24h curves & off-peak windows' },
    ],
  },
  {
    label: 'Data & Architecture',
    items: [
      { path: '/dataset', label: 'Dataset Management', icon: Database, description: 'Observations, CSV & ML retrain' },
      { path: '/about', label: 'About Project', icon: Info, description: 'Methodology & data sources' },
    ],
  },
];

export const DATA_SOURCE_META = {
  real_historical: {
    label: 'Real Historical',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  manual_observation: {
    label: 'Manual Observation',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
  synthetic_demo: {
    label: 'Synthetic Demo',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
};

export function formatHour(hour) {
  if (hour === null || hour === undefined || Number.isNaN(Number(hour))) return '—';
  const h = ((Number(hour) % 24) + 24) % 24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const displayHour = h % 12 === 0 ? 12 : h % 12;
  return `${String(h).padStart(2, '0')}:00 (${displayHour} ${suffix})`;
}

export function formatShortHour(hour) {
  if (hour === null || hour === undefined || Number.isNaN(Number(hour))) return '—';
  const h = ((Number(hour) % 24) + 24) % 24;
  return `${String(h).padStart(2, '0')}:00`;
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatNumber(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  return Math.round(Number(val)).toLocaleString('en-IN');
}

export function getPageMeta(pathname) {
  if (pathname.startsWith('/events/')) {
    return { title: 'Event Details', subtitle: 'Venue map, hourly profile & attendance logging' };
  }
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (item.path === pathname) {
        return { title: item.label, subtitle: item.description };
      }
    }
  }
  return { title: 'NammaCrowd AI', subtitle: 'Karnataka Local Event Crowd Level Predictor' };
}
