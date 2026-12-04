/**
 * SmartGenX messaging service — the policy layer over services/smsHorizon.js.
 *
 * Responsibilities (per the SMS Horizon integration spec):
 *   - resolve a school's own gateway config (multi-tenant isolation)
 *   - refuse to send (no fake success) when messaging is not configured/enabled
 *   - only allow APPROVED, pre-mapped templates — never arbitrary text from clients
 *   - normalize/validate recipient mobiles; skip invalid ones with a reason
 *   - batch recipients into provider-sized chunks (<= 500)
 *   - write a delivery-log row per recipient and an audit row per action
 *   - enforce idempotency so automated events never double-send
 *
 * SECURITY: the API key lives only in schools.messaging_config and is never
 * returned to clients in full, never logged, never placed in audit detail.
 */
const { db } = require('./dbRouter');
const sms = require('./smsHorizon');

// Canonical SmartGenX messaging events. The admin maps each to an APPROVED
// SMS Horizon template id/name in Settings → Messaging Gateway → Template Mapping.
// We never invent provider template ids — these are just our internal event keys.
const EVENTS = [
  'feeReminder', 'feePaymentConfirmation', 'attendance', 'studentRegistration',
  'studentNotice', 'examResult', 'examSchedule', 'examReminder', 'generalNotice', 'holidayNotice',
  'importantAnnouncement', 'meeting', 'staffNotification', 'staffAttendance', 'test',
];

// ── Config ──────────────────────────────────────────────────────────────────
async function loadSchool(schoolId) {
  const { rows } = await db.query(
    'SELECT school_id, name, messaging_config FROM schools WHERE school_id=$1', [schoolId]);
  return rows[0] || null;
}

function parseConfig(row) {
  const raw = row && row.messaging_config;
  if (!raw) return {};
  if (typeof raw === 'string') { try { return JSON.parse(raw); } catch { return {}; } }
  return raw;
}

function isConfigured(cfg) {
  return !!(cfg && cfg.enabled && (cfg.provider || 'smshorizon') === 'smshorizon'
    && (cfg.apiBaseUrl || sms.DEFAULT_BASE_URL) && cfg.apiKey);
}

// Client-safe view of the config — API key is NEVER returned in full.
function maskConfig(cfg) {
  const c = cfg || {};
  const key = c.apiKey || '';
  return {
    provider: c.provider || 'disabled',
    apiBaseUrl: c.apiBaseUrl || sms.DEFAULT_BASE_URL,
    senderId: c.senderId || '',
    authScheme: c.authScheme || 'bearer',
    authHeaderName: c.authHeaderName || '',
    countryCode: c.countryCode || sms.DEFAULT_COUNTRY,
    enabled: !!c.enabled,
    apiKeySet: !!key,
    apiKeyLast4: key ? String(key).slice(-4) : '',
    templates: c.templates || {},
    configured: isConfigured(c),
  };
}

// The approved template for an event — or null if the admin hasn't mapped one.
// Clients choose an EVENT, never a raw template, so arbitrary templates are
// impossible by construction.
function resolveTemplate(cfg, eventType) {
  const map = (cfg && cfg.templates) || {};
  const tpl = map[eventType];
  return tpl && String(tpl).trim() ? String(tpl).trim() : null;
}

function idempotencyKey({ schoolId, eventType, entityId, period }) {
  if (!entityId && !period) return null;
  return [schoolId, eventType, entityId || '-', period || '-'].join(':');
}

// ── Logging & audit ───────────────────────────────────────────────────────────
async function logRow(r) {
  const { rows } = await db.query(
    `INSERT INTO message_logs
       (school_id, provider, event_type, template, recipient, recipient_name,
        entity_id, reference_id, idempotency_key, status, provider_message_id, error, variables)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [r.schoolId, r.provider || 'smshorizon', r.eventType || null, r.template || null,
     r.recipient || null, r.recipientName || null, r.entityId || null, r.referenceId || null,
     r.idempotencyKey || null, r.status || 'queued', r.providerMessageId || null,
     r.error || null, JSON.stringify(r.variables || {})]
  );
  return rows[0] && rows[0].id;
}

async function updateLog(id, fields) {
  if (!id) return;
  const sets = [], vals = [];
  let i = 1;
  for (const [k, v] of Object.entries(fields)) { sets.push(`${k}=$${i++}`); vals.push(v); }
  sets.push(`updated_at=now()`);
  vals.push(id);
  await db.query(`UPDATE message_logs SET ${sets.join(', ')} WHERE id=$${i}`, vals);
}

async function audit(schoolId, actor, action, referenceId = null, detail = {}) {
  try {
    // Defensive: never allow a secret into the audit detail.
    const safe = { ...detail };
    delete safe.apiKey; delete safe.apiKeyLast4; delete safe.token; delete safe.secret;
    await db.query(
      `INSERT INTO messaging_audit (school_id, actor, action, reference_id, detail)
       VALUES ($1,$2,$3,$4,$5)`,
      [schoolId, actor || null, action, referenceId, JSON.stringify(safe)]);
  } catch (e) { console.warn('[messaging] audit failed:', e.message); }
}

async function findByIdemKey(key) {
  if (!key) return null;
  try {
    const { rows } = await db.query(
      'SELECT id, status, provider_message_id FROM message_logs WHERE idempotency_key=$1 LIMIT 1', [key]);
    return rows[0] || null;
  } catch { return null; }
}

// ── Core send ─────────────────────────────────────────────────────────────────
/**
 * sendSchoolMessage — the single entry point every SmartGenX feature uses.
 *
 * @param {object} p
 * @param {string} p.schoolId    REQUIRED — derived from the auth context, never the request body
 * @param {string} p.eventType   one of EVENTS; selects the approved template
 * @param {Array}  p.recipients  [{ mobile, name, vars, entityId }]  (or pass p.recipient)
 * @param {object} p.recipient   single recipient shorthand
 * @param {object} p.variables   default vars merged into each recipient's vars
 * @param {string} p.referenceId optional external reference
 * @param {string} p.period      optional period token for idempotency (e.g. '2026-10' or a due date)
 * @param {string} p.actor       username performing/triggering the send (for audit)
 * @returns {object} summary { ok, status, configured, sent, skipped, failed, duplicate, results, error }
 */
async function sendSchoolMessage(p) {
  const schoolId = p.schoolId;
  if (!schoolId) return { ok: false, error: 'schoolId is required.' };

  const school = await loadSchool(schoolId);
  if (!school) return { ok: false, error: 'School not found.' };
  const cfg = parseConfig(school);

  // No fake success — be explicit when not configured/enabled.
  if (!isConfigured(cfg)) {
    return { ok: false, configured: false, status: 'not_configured',
             error: 'SMS Horizon messaging is not configured for this school.' };
  }

  const eventType = p.eventType || 'generalNotice';
  const template = resolveTemplate(cfg, eventType);
  if (!template) {
    return { ok: false, configured: true, status: 'no_template',
             error: `No approved template is mapped for "${eventType}". Configure it in Messaging Gateway → Template Mapping.` };
  }

  // Normalize the recipient list.
  const inputList = p.recipients || (p.recipient ? [p.recipient] : []);
  if (!inputList.length) return { ok: false, configured: true, error: 'No recipients supplied.' };

  const country = cfg.countryCode || sms.DEFAULT_COUNTRY;
  const valid = [];
  const results = [];
  for (const r of inputList) {
    const norm = sms.normalizeMobile(r.mobile, country);
    const base = { name: r.name || null, entityId: r.entityId || null, requested: r.mobile };
    if (!norm.ok) {
      // Skipped — NOT a success. Logged with reason.
      const idem = idempotencyKey({ schoolId, eventType, entityId: r.entityId, period: p.period });
      await safeLog({ schoolId, eventType, template, recipient: String(r.mobile || ''),
        recipientName: r.name, entityId: r.entityId, referenceId: p.referenceId,
        idempotencyKey: null, status: 'skipped', error: norm.reason,
        variables: { ...(p.variables || {}), ...(r.vars || {}) } });
      results.push({ ...base, status: 'skipped', reason: norm.reason });
      continue;
    }
    // Per-recipient idempotency (automated events).
    const idem = idempotencyKey({ schoolId, eventType, entityId: r.entityId, period: p.period });
    if (idem) {
      const dup = await findByIdemKey(idem);
      if (dup) { results.push({ ...base, mobile: norm.mobile, status: 'duplicate', logId: dup.id }); continue; }
    }
    valid.push({
      mobile: norm.mobile,
      name: r.name || null,
      entityId: r.entityId || null,
      vars: { ...(p.variables || {}), ...(r.vars || {}) },
      ref: p.referenceId || idem || undefined,
      idem,
    });
  }

  if (!valid.length) {
    return { ok: true, configured: true, status: 'done',
      sent: 0, skipped: results.filter(r => r.status === 'skipped').length,
      failed: 0, duplicate: results.filter(r => r.status === 'duplicate').length, results };
  }

  // Pre-create 'queued' log rows (so idempotency is reserved before the network call).
  for (const v of valid) {
    v.logId = await safeLog({ schoolId, eventType, template, recipient: v.mobile,
      recipientName: v.name, entityId: v.entityId, referenceId: v.ref,
      idempotencyKey: v.idem, status: 'queued', variables: v.vars });
  }

  // Batch and send.
  let sent = 0, failed = 0;
  for (const batch of sms.chunk(valid, sms.MAX_RECIPIENTS)) {
    const res = await sms.sendBatch(cfg, template,
      batch.map(v => ({ mobile: v.mobile, vars: v.vars, ref: v.ref })));
    for (const v of batch) {
      if (res.ok) {
        await updateLog(v.logId, { status: res.status, provider_message_id: res.providerId || null, error: null });
        results.push({ mobile: v.mobile, name: v.name, status: res.status, providerMessageId: res.providerId || null, logId: v.logId });
        sent++;
      } else {
        await updateLog(v.logId, { status: 'failed', error: res.error || 'Send failed.' });
        results.push({ mobile: v.mobile, name: v.name, status: 'failed', reason: res.error, logId: v.logId });
        failed++;
      }
    }
  }

  await audit(schoolId, p.actor, failed && !sent ? 'message_failed' : 'auto_triggered', p.referenceId,
    { eventType, template, recipients: valid.length, sent, failed });

  return {
    ok: failed === 0,
    configured: true,
    status: 'done',
    sent, failed,
    skipped: results.filter(r => r.status === 'skipped').length,
    duplicate: results.filter(r => r.status === 'duplicate').length,
    results,
  };
}

// Insert a log row but never let a logging failure break a send.
async function safeLog(r) {
  try { return await logRow(r); } catch (e) { console.warn('[messaging] log failed:', e.message); return null; }
}

module.exports = {
  EVENTS,
  loadSchool, parseConfig, isConfigured, maskConfig, resolveTemplate,
  idempotencyKey, audit, sendSchoolMessage,
};
