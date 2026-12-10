const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const res = await fetch(url, { ...options, headers });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errJson = await res.json();
      if (typeof errJson.detail === 'string') {
        detail = errJson.detail;
      } else if (Array.isArray(errJson.detail)) {
        detail = errJson.detail.map((d) => `${d.loc?.slice(-1)[0] || 'field'}: ${d.msg}`).join('; ');
      }
    } catch {
      // keep status text fallback
    }
    throw new Error(detail);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return res.json();
  }
  return res;
}

function buildQuery(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      sp.append(k, String(v));
    }
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export const api = {
  baseUrl: API_BASE,

  // Health
  getHealth: () => request('/api/health'),

  // Locations
  getStates: () => request('/api/locations/states'),
  createState: (payload) => request('/api/locations/states', { method: 'POST', body: JSON.stringify(payload) }),
  getDistricts: (stateId = 1) => request(`/api/locations/districts${buildQuery({ state_id: stateId })}`),
  getCities: (districtId) => request(`/api/locations/cities${buildQuery({ district_id: districtId })}`),
  getVenues: (params = {}) => request(`/api/locations/venues${buildQuery(params)}`),
  createVenue: (payload) => request('/api/locations/venues', { method: 'POST', body: JSON.stringify(payload) }),

  // Events
  getEvents: (params = {}) => request(`/api/events${buildQuery(params)}`),
  getEventDetail: (id) => request(`/api/events/${id}`),
  createEvent: (payload) => request('/api/events', { method: 'POST', body: JSON.stringify(payload) }),
  addEventObservation: (id, payload) =>
    request(`/api/events/${id}/observations`, { method: 'POST', body: JSON.stringify(payload) }),
  deleteEvent: (id) => request(`/api/events/${id}`, { method: 'DELETE' }),

  // Predictions
  predictCrowd: (payload) => request('/api/predictions/predict', { method: 'POST', body: JSON.stringify(payload) }),
  getPredictionHistory: (limit = 20) => request(`/api/predictions/history${buildQuery({ limit })}`),

  // Analytics & Map
  getDashboardAnalytics: () => request('/api/analytics/dashboard'),
  getHistoricalAnalytics: (params = {}) => request(`/api/analytics/historical${buildQuery(params)}`),
  getPeakHoursAnalytics: (params = {}) => request(`/api/analytics/peak-hours${buildQuery(params)}`),
  getMapData: (params = {}) => request(`/api/analytics/map${buildQuery(params)}`),

  // Dataset & ML
  getDatasetRecords: (params = {}) => request(`/api/dataset/records${buildQuery(params)}`),
  addDatasetRecord: (payload) => request('/api/dataset/records', { method: 'POST', body: JSON.stringify(payload) }),
  deleteDatasetRecord: (id) => request(`/api/dataset/records/${id}`, { method: 'DELETE' }),
  importCsv: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request('/api/dataset/import-csv', { method: 'POST', body: fd });
  },
  getExportCsvUrl: () => `${API_BASE}/api/dataset/export-csv`,
  getMlStatus: () => request('/api/ml/status'),
  trainMlModels: () => request('/api/ml/train', { method: 'POST' }),

  // Settings / Thresholds
  getThresholds: () => request('/api/settings/thresholds'),
  updateThresholds: (thresholds) =>
    request('/api/settings/thresholds', { method: 'PUT', body: JSON.stringify({ thresholds }) }),
};
