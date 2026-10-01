/**
 * Mobile (Capacitor) only: auto-discover the Admin desktop on the school LAN via
 * zeroconf/Bonjour and store its address as the API base — teachers never type a
 * URL. No-op on the web build. Mirrors backend/services/discovery.js (which
 * advertises `_smartgenx._tcp`).
 */
const SERVICE = { type: '_smartgenx._tcp.', domain: 'local.' };

const isNative = () => {
  const Cap = typeof window !== 'undefined' && window.Capacitor;
  return !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
};

/** True when running inside the Capacitor (Android) build — the teacher app. */
export const isNativePlatform = isNative;

/**
 * The fixed PRODUCTION cloud API URL, baked in at build time via
 * REACT_APP_API_URL. When present, this is the primary connection method and
 * the app needs NO LAN discovery, no school Wi-Fi, and no Admin-PC IP — it
 * talks to the central backend over the public Internet (HTTPS).
 */
export const PROD_API_URL = (process.env.REACT_APP_API_URL || '').replace(/\/+$/, '');

/** True when this build ships with a fixed cloud backend (production mode). */
export const hasProductionBackend = () => !!PROD_API_URL;

/** Set the Admin base manually (e.g. from a "Connect to School" screen). */
export function setAdminBase(host, port) {
  localStorage.setItem('sgx_api_base', `http://${host}:${port}`);
}

/**
 * Set the Admin base from free-text user input on the "Connect to School"
 * screen. Accepts either:
 *   - a bare LAN IP/host (optionally "host:port") — defaults to
 *     http://<host>:5000, matching the on-WiFi flow to the offline desktop app
 *   - a full URL (https://yourdomain.com[:port]) — for connecting over
 *     mobile internet / cellular data to a VPS-hosted backend
 * Returns the normalized base that was saved, or null if input was empty.
 */
export function setAdminBaseFromInput(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const base = /^https?:\/\//i.test(trimmed)
    ? trimmed.replace(/\/+$/, '')
    : (() => {
        const [host, port] = trimmed.replace(/\/+$/, '').split(':');
        return `http://${host}:${port || 5000}`;
      })();
  localStorage.setItem('sgx_api_base', base);
  return base;
}

export function getAdminBase() {
  return localStorage.getItem('sgx_api_base') || null;
}

/** The base URL the app will actually call: manual override, else the cloud API. */
export function currentApiBase() {
  return getAdminBase() || PROD_API_URL || '';
}

// Is the SmartGenX API itself reachable AND healthy? (real request, not navigator.onLine)
async function probeApiHealth(base, timeoutMs = 6000) {
  if (!base) return false;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const r = await fetch(`${base.replace(/\/+$/, '')}/api/health`, { signal: ctrl.signal, cache: 'no-store' });
    clearTimeout(t);
    if (!r.ok) return false;
    const j = await r.json().catch(() => null);
    return !!(j && j.status === 'ok');
  } catch { return false; }
}

// Is the phone actually on the Internet? Uses an opaque (no-cors) request to a
// well-known 204 endpoint — resolves iff a network path exists, regardless of CORS.
async function probeInternet(timeoutMs = 5000) {
  const urls = ['https://www.gstatic.com/generate_204', 'https://clients3.google.com/generate_204'];
  for (const u of urls) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);
      await fetch(u, { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal });
      clearTimeout(t);
      return true; // a resolved fetch (even opaque) means the network is reachable
    } catch { /* try next */ }
  }
  return false;
}

/**
 * Proper connectivity diagnosis (§8) — never conflates "no Internet" with
 * "server down". Returns one of:
 *   'connected'  — Internet up AND SmartGenX API healthy
 *   'server-down'— Internet up but the API is unreachable/unhealthy
 *   'no-internet'— the device has no Internet at all
 */
export async function diagnoseConnection() {
  const base = currentApiBase();
  if (await probeApiHealth(base)) return 'connected';
  if (await probeInternet()) return 'server-down';
  return 'no-internet';
}

const SCAN_PORT = 5000; // the Admin server's port

// Is this URL the SmartGenX Admin server? (public /api/health signature)
async function probe(base, timeoutMs = 600) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const r = await fetch(`${base}/api/health`, { signal: ctrl.signal, cache: 'no-store' });
    clearTimeout(t);
    if (!r.ok) return false;
    const j = await r.json();
    return !!(j && j.status === 'ok');
  } catch { return false; }
}

// Best-effort phone LAN IP via WebRTC (no native plugin) to narrow the scan.
function getLocalIP() {
  return new Promise((resolve) => {
    try {
      const pc = new RTCPeerConnection({ iceServers: [] });
      let done = false;
      const finish = (v) => { if (!done) { done = true; try { pc.close(); } catch {} resolve(v); } };
      pc.createDataChannel('x');
      pc.onicecandidate = (e) => {
        if (!e || !e.candidate) return;
        const m = /(\d{1,3}(?:\.\d{1,3}){3})/.exec(e.candidate.candidate || '');
        if (m && /^(10|172|192)\./.test(m[1]) && !m[1].endsWith('.local')) finish(m[1]);
      };
      pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(() => finish(null));
      setTimeout(() => finish(null), 1500);
    } catch { resolve(null); }
  });
}

// Scan a /24 subnet (e.g. "192.168.1") for the Admin server.
async function scanSubnet(prefix, concurrency = 28) {
  const hosts = Array.from({ length: 254 }, (_, i) => `http://${prefix}.${i + 1}:${SCAN_PORT}`);
  let found = null, idx = 0;
  const worker = async () => {
    while (idx < hosts.length && !found) {
      const base = hosts[idx++];
      if (await probe(base)) found = base;
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  return found;
}

// Find the server by scanning the LAN — works even when mDNS/multicast is blocked.
async function discoverByScan() {
  const subnets = [];
  const ip = await getLocalIP();
  if (ip) subnets.push(ip.split('.').slice(0, 3).join('.'));
  ['192.168.1', '192.168.0', '192.168.29', '192.168.43', '192.168.31', '10.0.0']
    .forEach((s) => { if (!subnets.includes(s)) subnets.push(s); });
  for (const sn of subnets) {
    const base = await scanSubnet(sn);
    if (base) return base;
  }
  return null;
}

/**
 * Resolve the Admin endpoint. Two automatic methods, no typing required:
 *   1. mDNS (fast, when the router allows multicast)
 *   2. LAN scan (robust fallback — probes the network for the server directly)
 * Returns true if connected. Best run in the background (it can take a few
 * seconds); the UI shows progress and a manual fallback.
 */
export async function ensureAdminConnection({ timeoutMs = 4000, force = false } = {}) {
  if (!isNative()) return true;              // web: same-origin '/api'
  if (getAdminBase() && !force) return true; // manual override already set
  // Production build: a fixed cloud API is baked in — no LAN discovery needed.
  // (LAN scan stays available only for dev/on-prem builds with no cloud URL,
  // or when the user forces a re-scan from the hidden Advanced option.)
  if (hasProductionBackend() && !force) return true;

  // 1. mDNS
  try {
    const { ZeroConf } = await import('capacitor-zeroconf');
    const found = await new Promise((resolve) => {
      let settled = false;
      const finish = (v) => { if (!settled) { settled = true; resolve(v); } };
      ZeroConf.watch(SERVICE, (result) => {
        const svc = result && result.service;
        if (result && result.action === 'resolved' && svc && svc.ipv4Addresses && svc.ipv4Addresses.length) {
          finish({ host: svc.ipv4Addresses[0], port: svc.port });
        }
      });
      setTimeout(() => finish(null), timeoutMs);
    });
    try { await ZeroConf.unwatch(SERVICE); } catch { /* ignore */ }
    if (found) { setAdminBase(found.host, found.port); return true; }
  } catch { /* mDNS unavailable — fall through to scan */ }

  // 2. LAN scan
  try {
    const base = await discoverByScan();
    if (base) { localStorage.setItem('sgx_api_base', base); return true; }
  } catch { /* ignore */ }

  return false;
}
