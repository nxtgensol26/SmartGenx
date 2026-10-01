/**
 * SMS Horizon RCS/SMS provider client.
 *
 * This module ONLY talks to the provider. It has no notion of schools, tenants,
 * templates-approval or logging — that policy lives in services/messaging.js.
 *
 * Confirmed from the project configuration:
 *   Base URL : https://smshorizon.com/api/v2/rcs
 *   Endpoint : POST /send
 *   Body     : { template, recipients: [{ mobile, vars, ref }] }   (max 500 recipients)
 *
 * NOT confirmed by the provided docs → kept configurable and clearly marked,
 * never assumed/invented:
 *   - the authentication mechanism (header vs query, scheme/name)
 *   - the exact success/response envelope and where the provider message id sits
 * Configure these per school via messaging_config.{authScheme,authHeaderName}.
 */
const axios = require('axios');

const MAX_RECIPIENTS = 500;        // provider hard limit per request
const DEFAULT_BASE_URL = 'https://smshorizon.com/api/v2/rcs';
const DEFAULT_COUNTRY = '91';      // India — this product's market; configurable per school

// ── Mobile number handling ──────────────────────────────────────────────────
// Normalize to the digits-with-country-code form the provider expects.
// Returns { ok, mobile, reason }. Never throws.
function normalizeMobile(raw, countryCode = DEFAULT_COUNTRY) {
  const digits = String(raw == null ? '' : raw).replace(/\D/g, '');
  if (!digits) return { ok: false, reason: 'Parent mobile number not available.' };
  let full = digits;
  if (digits.length === 10) full = `${countryCode}${digits}`;          // bare local → add CC
  else if (digits.length === 11 && digits.startsWith('0')) full = `${countryCode}${digits.slice(1)}`;
  // Valid E.164-ish range after normalization.
  if (full.length < 11 || full.length > 15) {
    return { ok: false, reason: `Invalid mobile number (${raw}).` };
  }
  return { ok: true, mobile: full };
}

// Split an array into batches of at most `size`.
function chunk(arr, size = MAX_RECIPIENTS) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// Build the auth bits of the request from per-school config, without logging them.
function authFor(cfg) {
  const key = cfg.apiKey || '';
  const scheme = (cfg.authScheme || 'bearer').toLowerCase();
  if (scheme === 'query')         return { headers: {}, params: { [cfg.authHeaderName || 'apikey']: key } };
  if (scheme === 'apikey-header') return { headers: { [cfg.authHeaderName || 'apikey']: key }, params: {} };
  // default: bearer
  return { headers: { Authorization: `Bearer ${key}` }, params: {} };
}

// Best-effort extraction of a provider message/reference id from an unknown
// response envelope — never assumes a fixed shape.
function extractProviderId(data, ref) {
  if (!data || typeof data !== 'object') return null;
  const cand = data.messageId || data.message_id || data.id || data.requestId || data.request_id;
  if (cand) return String(cand);
  const list = data.data || data.results || data.recipients || data.messages;
  if (Array.isArray(list) && list.length) {
    const first = ref ? (list.find(x => x && (x.ref === ref)) || list[0]) : list[0];
    if (first && typeof first === 'object') {
      const id = first.messageId || first.message_id || first.id || first.ref;
      if (id) return String(id);
    }
  }
  return null;
}

// Map a provider outcome to one of our internal statuses. We NEVER return
// 'delivered' from a send call — only the provider's own delivery confirmation
// (webhook/poll, not implemented here) may upgrade a row to 'delivered'.
function statusFromResponse(httpOk, data) {
  if (!httpOk) return 'failed';
  const s = String((data && (data.status || data.state)) || '').toLowerCase();
  if (s.includes('fail') || s.includes('reject') || s.includes('error')) return 'failed';
  if (s.includes('fallback')) return 'fallback';
  if (s === 'sent') return 'sent';
  return 'accepted'; // provider took the request; delivery not yet confirmed
}

/**
 * Send ONE batch (already <= MAX_RECIPIENTS) of recipients for a single template.
 * recipients: [{ mobile, vars, ref }]
 * Returns { ok, status, providerId, raw, error } — `raw` is the provider body
 * (safe: contains no credentials). Never throws.
 */
async function sendBatch(cfg, template, recipients) {
  if (recipients.length > MAX_RECIPIENTS) {
    return { ok: false, status: 'failed', error: `Batch exceeds ${MAX_RECIPIENTS} recipients.` };
  }
  const baseUrl = (cfg.apiBaseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const { headers, params } = authFor(cfg);
  const body = {
    template,
    recipients: recipients.map(r => ({
      mobile: r.mobile,
      vars: r.vars || {},
      ref: r.ref || undefined,
    })),
  };
  if (cfg.senderId) body.sender = cfg.senderId;
  try {
    const resp = await axios.post(`${baseUrl}/send`, body, {
      headers: { 'Content-Type': 'application/json', ...headers },
      params,
      timeout: 20000,
      validateStatus: () => true, // we classify ourselves
    });
    const httpOk = resp.status >= 200 && resp.status < 300;
    if (!httpOk) {
      return {
        ok: false,
        status: resp.status === 429 ? 'failed' : 'failed',
        error: safeError(resp.status, resp.data),
        raw: redact(resp.data),
      };
    }
    return {
      ok: true,
      status: statusFromResponse(true, resp.data),
      providerId: extractProviderId(resp.data, recipients[0] && recipients[0].ref),
      raw: redact(resp.data),
    };
  } catch (err) {
    // Network/timeout/DNS — never leak internal stack or secrets.
    const reason = err.code === 'ECONNABORTED' ? 'Provider request timed out.'
      : err.code === 'ENOTFOUND' || err.code === 'ECONNREFUSED' ? 'Provider unavailable.'
      : 'Provider request failed.';
    return { ok: false, status: 'failed', error: reason };
  }
}

// Lightweight connectivity/credential probe. The provider has no documented
// "ping" endpoint, so we do a minimal send-shaped request with zero recipients
// and treat an auth/HTTP-level rejection as the signal. Clearly best-effort.
async function testConnection(cfg) {
  const baseUrl = (cfg.apiBaseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  if (!cfg.apiKey) return { ok: false, error: 'No API key configured.' };
  const { headers, params } = authFor(cfg);
  try {
    const resp = await axios.post(`${baseUrl}/send`, { template: '__connection_test__', recipients: [] }, {
      headers: { 'Content-Type': 'application/json', ...headers },
      params, timeout: 15000, validateStatus: () => true,
    });
    if (resp.status === 401 || resp.status === 403) {
      return { ok: false, error: 'Authentication failed — check the API key.' };
    }
    if (resp.status >= 500) return { ok: false, error: 'Provider is currently unavailable.' };
    // Any non-auth response means the host is reachable and the key was accepted
    // at the transport level (the empty-recipients body may still be rejected as
    // a 400, which is fine for a reachability check).
    return { ok: true, httpStatus: resp.status };
  } catch (err) {
    const reason = err.code === 'ENOTFOUND' ? 'Base URL not reachable (DNS).'
      : err.code === 'ECONNABORTED' ? 'Connection timed out.'
      : 'Could not reach the provider.';
    return { ok: false, error: reason };
  }
}

// Provider error → safe, user-facing reason. Never includes credentials.
function safeError(httpStatus, data) {
  if (httpStatus === 401 || httpStatus === 403) return 'Provider rejected the credentials.';
  if (httpStatus === 429) return 'Provider rate limit reached — try again shortly.';
  if (httpStatus === 400) {
    const msg = data && (data.message || data.error);
    return msg ? `Provider rejected the request: ${String(msg).slice(0, 180)}` : 'Provider rejected the request (invalid template or data).';
  }
  if (httpStatus >= 500) return 'Provider is currently unavailable.';
  return `Provider returned HTTP ${httpStatus}.`;
}

// Strip anything secret-looking from a response body before we store/return it.
function redact(data) {
  try {
    const s = JSON.stringify(data);
    return JSON.parse(s.replace(/("?(api[_-]?key|authorization|token|secret)"?\s*[:=]\s*")[^"]*(")/gi, '$1***$3'));
  } catch { return undefined; }
}

module.exports = {
  MAX_RECIPIENTS, DEFAULT_BASE_URL, DEFAULT_COUNTRY,
  normalizeMobile, chunk, sendBatch, testConnection,
  // exported for unit tests:
  _extractProviderId: extractProviderId, _statusFromResponse: statusFromResponse, _safeError: safeError,
};
