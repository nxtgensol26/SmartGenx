import axios from 'axios';

// Backend base resolution, in priority order:
//   1. `sgx_api_base` in localStorage — a manual override set from the hidden
//      "Advanced / connect to a local server" option (LAN IP or custom URL).
//      Kept for development/on-prem, NOT shown to normal teachers.
//   2. REACT_APP_API_URL — the fixed PRODUCTION cloud API, baked in at build
//      time (e.g. https://api.yourdomain.com). This is how the shipped Teacher
//      APK and the Admin EXE reach the central backend over the public Internet,
//      with no LAN/Wi-Fi dependency.
//   3. '/api' — same-origin fallback for the web build served by the API itself.
const PROD_API = (process.env.REACT_APP_API_URL || '').replace(/\/+$/, '');

const savedBase = () => {
  try {
    const saved = localStorage.getItem('sgx_api_base');
    return saved ? saved.replace(/\/+$/, '') : '';
  } catch { return ''; }
};

const resolveHost = () => savedBase() || PROD_API || '';

const resolveBase = () => {
  const host = resolveHost();
  return host ? host + '/api' : '/api';
};

// Same host resolution, without the '/api' suffix — for building <img>/<a> URLs
// to uploaded files (photos, documents, logos) that must point at the backend.
export const resolveAssetBase = () => resolveHost();

const api = axios.create({ baseURL: resolveBase() });

// Attach JWT token to every request; re-resolve base each call (mobile sets it
// after LAN discovery, which may finish after this module loads).
api.interceptors.request.use((config) => {
  config.baseURL = resolveBase();
  const token = localStorage.getItem('sgx_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Handle auth errors and payment-required responses globally
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err.response?.status;

    // Expired / invalid token → clear all cached app data and send to login
    if (status === 401) {
      Object.keys(localStorage).filter(k => k.startsWith('sgx_')).forEach(k => localStorage.removeItem(k));
      window.location.href = '/login';
    }

    return Promise.reject(err);
  }
);

export default api;
