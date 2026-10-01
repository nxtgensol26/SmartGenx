const router = require('express').Router();
const { db, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireAdmin } = require('../middleware/auth');
const sms = require('../services/smsHorizon');
const messaging = require('../services/messaging');

// Every route is admin-only and strictly scoped to the authenticated school.
// The tenant is ALWAYS req.user.schoolId — never read from the request body.
router.use(authenticate, requireAdmin);

const MASK = '••••••••'; // what the client shows for an already-set key

// ── Config ──────────────────────────────────────────────────────────────────
// GET /api/messaging/config — masked config (API key NEVER returned in full).
router.get('/config', async (req, res) => {
  try {
    const school = await messaging.loadSchool(req.user.schoolId);
    const cfg = messaging.parseConfig(school);
    res.json({ ...messaging.maskConfig(cfg), events: messaging.EVENTS });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PUT /api/messaging/config — save provider configuration.
// The API key is only overwritten when a new, non-masked value is supplied.
router.put('/config', async (req, res) => {
  try {
    const schoolId = req.user.schoolId;
    const school = await messaging.loadSchool(schoolId);
    const prev = messaging.parseConfig(school);
    const b = req.body || {};

    const next = { ...prev };
    const strFields = ['provider', 'apiBaseUrl', 'senderId', 'authScheme', 'authHeaderName', 'countryCode'];
    for (const f of strFields) if (b[f] !== undefined) next[f] = String(b[f]).trim();
    if (b.enabled !== undefined) next.enabled = !!b.enabled;
    if (b.templates && typeof b.templates === 'object') {
      next.templates = {};
      for (const ev of messaging.EVENTS) {
        if (b.templates[ev] !== undefined) next.templates[ev] = String(b.templates[ev]).trim();
        else if (prev.templates && prev.templates[ev]) next.templates[ev] = prev.templates[ev];
      }
    }
    // API key: ignore empty / masked placeholder so a save doesn't wipe it.
    if (typeof b.apiKey === 'string' && b.apiKey.trim() && b.apiKey.trim() !== MASK) {
      next.apiKey = b.apiKey.trim();
    }
    if (!next.provider) next.provider = 'smshorizon';

    await db.query('UPDATE schools SET messaging_config=$1 WHERE school_id=$2',
      [JSON.stringify(next), schoolId]);

    const enabledChanged = prev.enabled !== next.enabled;
    await messaging.audit(schoolId, req.user.username || req.user.id, 'config_saved', null,
      { provider: next.provider, enabled: next.enabled, templatesMapped: Object.keys(next.templates || {}).length });
    if (enabledChanged) {
      await messaging.audit(schoolId, req.user.username || req.user.id, next.enabled ? 'enabled' : 'disabled');
    }
    res.json({ message: 'Messaging configuration saved', config: messaging.maskConfig(next) });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// ── Test connection ───────────────────────────────────────────────────────────
router.post('/test-connection', async (req, res) => {
  try {
    const school = await messaging.loadSchool(req.user.schoolId);
    const cfg = messaging.parseConfig(school);
    if (!cfg.apiKey) return res.status(400).json({ ok: false, error: 'Save an API key first.' });
    const result = await sms.testConnection(cfg);
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) { res.status(500).json({ ok: false, error: 'Connection test failed.' }); }
});

// ── Send a test message ─────────────────────────────────────────────────────────
// Body: { to, eventType }  — uses the approved template mapped to eventType.
router.post('/test-send', async (req, res) => {
  try {
    const { to, eventType = 'test', variables } = req.body || {};
    if (!to) return res.status(400).json({ error: 'Enter a mobile number to send the test to.' });
    const out = await messaging.sendSchoolMessage({
      schoolId: req.user.schoolId, eventType,
      recipient: { mobile: to, name: 'Test', vars: variables || {} },
      actor: req.user.username || req.user.id,
    });
    await messaging.audit(req.user.schoolId, req.user.username || req.user.id, 'test_sent', null,
      { eventType, status: out.status });
    if (!out.configured) return res.status(400).json(out);
    // Report provider outcome honestly — do not claim delivery.
    const first = (out.results && out.results[0]) || {};
    res.status(out.ok ? 200 : 400).json({
      ok: out.ok, status: first.status || out.status,
      providerMessageId: first.providerMessageId || null,
      reason: first.reason || out.error || null,
    });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// ── Delivery logs (admin-only, this school only) ────────────────────────────────
router.get('/logs', async (req, res) => {
  try {
    const { date, event, status, recipient, template, limit } = req.query;
    let q = 'SELECT * FROM message_logs WHERE school_id=$1';
    const params = [req.user.schoolId]; let i = 2;
    if (date)      { q += ` AND created_at::date = $${i++}`; params.push(date); }
    if (event)     { q += ` AND event_type = $${i++}`;       params.push(event); }
    if (status)    { q += ` AND status = $${i++}`;           params.push(status); }
    if (template)  { q += ` AND template = $${i++}`;         params.push(template); }
    if (recipient) { q += ` AND recipient LIKE $${i++}`;     params.push(`%${recipient}%`); }
    q += ` ORDER BY created_at DESC LIMIT $${i}`;
    params.push(Math.min(Number(limit) || 200, 1000));
    const { rows } = await db.query(q, params);
    // message_logs never stores credentials, so rows are safe to return as-is.
    res.json(normalizeAll(rows));
  } catch (err) {
    if (err.code === '42P01') return res.json([]); // table missing on an un-migrated DB
    res.status(500).json({ error: err.message });
  }
});

// ── Bulk / notice send ──────────────────────────────────────────────────────────
// Body: { eventType, variables?, noticeId?, recipients?: [{mobile,name,vars,entityId}],
//         target?: { type:'class'|'all'|'students', class?, section?, studentIds?[] } }
// Resolves recipients, batches to <=500, and (for large sends) processes in the
// background so the request doesn't block.
router.post('/send', async (req, res) => {
  try {
    const schoolId = req.user.schoolId;
    const { eventType = 'generalNotice', variables = {}, noticeId, recipients, target } = req.body || {};

    let list = Array.isArray(recipients) ? recipients.slice() : [];

    if (target && typeof target === 'object') {
      let q = "SELECT id, name, class, parent_phone FROM students WHERE school_id=$1 AND is_active=true";
      const params = [schoolId]; let i = 2;
      if (target.type === 'class' && target.class) { q += ` AND class=$${i++}`; params.push(String(target.class)); }
      if (target.section) { q += ` AND section=$${i++}`; params.push(String(target.section)); }
      if (target.type === 'students' && Array.isArray(target.studentIds) && target.studentIds.length) {
        q += ` AND id = ANY($${i++})`; params.push(target.studentIds);
      }
      const { rows } = await db.query(q, params);
      for (const s of rows) {
        list.push({ mobile: s.parent_phone, name: s.name, entityId: s.id,
          vars: { student: s.name, class: s.class } });
      }
    }

    if (!list.length) return res.status(400).json({ error: 'No recipients resolved for this send.' });

    const payload = {
      schoolId, eventType, variables,
      recipients: list,
      period: noticeId || null,                 // stable id => double-click/retry safe
      referenceId: noticeId || null,
      actor: req.user.username || req.user.id,
    };

    await messaging.audit(schoolId, payload.actor, 'bulk_initiated', noticeId || null,
      { eventType, recipients: list.length });

    // Small sends: run inline and return the result. Large sends: 202 + background.
    if (list.length <= sms.MAX_RECIPIENTS) {
      const out = await messaging.sendSchoolMessage(payload);
      return res.status(out.configured === false ? 400 : 200).json(out);
    }
    // Non-blocking for large batches.
    res.status(202).json({ accepted: true, recipients: list.length,
      batches: Math.ceil(list.length / sms.MAX_RECIPIENTS),
      message: 'Bulk send started — track progress in Delivery Logs.' });
    setImmediate(() => {
      messaging.sendSchoolMessage(payload)
        .catch(e => console.error('[messaging] bulk send failed:', e.message));
    });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// ── Audit trail (admin-only) ───────────────────────────────────────────────────
router.get('/audit', async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT * FROM messaging_audit WHERE school_id=$1 ORDER BY created_at DESC LIMIT 200',
      [req.user.schoolId]);
    res.json(normalizeAll(rows));
  } catch (err) {
    if (err.code === '42P01') return res.json([]);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
