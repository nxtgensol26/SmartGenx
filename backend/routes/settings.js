const router = require('express').Router();
const { db, normalize } = require('../services/dbRouter');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { buildSet } = require('../services/db');
const { uploadLogo, handleUploadError } = require('../middleware/upload');

router.get('/school', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query('SELECT * FROM schools WHERE school_id=$1', [req.user.schoolId]);
    res.json(normalize(rows[0]) || {});
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /settings/admin-count — "Total Staff" on the dashboard = teachers + admins.
// No dedicated admins-listing endpoint exists elsewhere, so this is intentionally minimal.
router.get('/admin-count', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query('SELECT COUNT(*) AS count FROM admins WHERE school_id=$1', [req.user.schoolId]);
    res.json({ count: Number(rows[0]?.count || 0) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.put('/school', authenticate, requireAdmin, uploadLogo.single('logo'), handleUploadError, async (req, res) => {
  try {
    const b = req.body;
    const updateData = {};
    const map = { name:'name', address:'address', board:'board', principalName:'principal_name', email:'email', phone:'phone', academicYear:'academic_year', website:'website', automationWebhookUrl:'automation_webhook_url' };
    for (const [camel, snake] of Object.entries(map)) {
      if (b[camel] !== undefined) updateData[snake] = b[camel];
      if (b[snake] !== undefined) updateData[snake] = b[snake];
    }
    if (req.file) updateData.logo = `/uploads/logos/${req.file.filename}`;
    const built = buildSet(updateData);
    if (!built) return res.json({});
    const { rows } = await db.query(
      `UPDATE schools SET ${built.sets} WHERE school_id=$${built.next} RETURNING *`,
      [...built.vals, req.user.schoolId]
    );
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// ── Automations (scheduled reminders/alerts run by the embedded server) ──────
const AUTOMATION_KEYS = ['feeReminders', 'attendanceAlerts', 'examReminders', 'holidayNotices', 'autoReceipt'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

router.get('/automations', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query('SELECT automations FROM schools WHERE school_id=$1', [req.user.schoolId]);
    const { _runs, ...config } = rows[0]?.automations || {};
    res.json(config);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.put('/automations', authenticate, requireAdmin, async (req, res) => {
  try {
    const clean = {};
    for (const key of AUTOMATION_KEYS) {
      const cfg = req.body[key];
      if (!cfg || typeof cfg !== 'object') continue;
      const entry = { enabled: !!cfg.enabled };
      if (key !== 'autoReceipt') {
        if (!TIME_RE.test(cfg.time || '')) {
          return res.status(400).json({ error: `Invalid time for ${key} — use HH:MM (24h)` });
        }
        entry.time = cfg.time;
      }
      if (key === 'examReminders') {
        entry.daysBefore = Math.min(30, Math.max(1, Number(cfg.daysBefore) || 3));
      }
      clean[key] = entry;
    }
    // Preserve _runs so saving settings doesn't re-fire today's already-run jobs
    const { rows } = await db.query('SELECT automations FROM schools WHERE school_id=$1', [req.user.schoolId]);
    const _runs = rows[0]?.automations?._runs || {};
    await db.query('UPDATE schools SET automations=$1 WHERE school_id=$2',
      [JSON.stringify({ ...clean, _runs }), req.user.schoolId]);
    res.json({ message: 'Automations saved', automations: clean });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.put('/twilio', authenticate, requireAdmin, async (req, res) => {
  try {
    // Messaging config: Twilio (sid/token/phone/whatsapp) and/or direct Meta
    // WhatsApp Cloud API (metaPhoneNumberId/metaAccessToken/metaTemplate*).
    // Merged with the existing config so saving one section keeps the other.
    const ALLOWED = ['sid', 'token', 'phone', 'whatsapp', 'whatsappBusinessName',
      'metaPhoneNumberId', 'metaAccessToken', 'metaTemplateName', 'metaTemplateLang'];
    const { rows } = await db.query('SELECT twilio_config FROM schools WHERE school_id=$1', [req.user.schoolId]);
    const merged = { ...(rows[0]?.twilio_config || {}) };
    for (const key of ALLOWED) {
      if (req.body[key] !== undefined) merged[key] = String(req.body[key]).trim();
    }
    await db.query('UPDATE schools SET twilio_config=$1 WHERE school_id=$2',
      [JSON.stringify(merged), req.user.schoolId]);
    res.json({ message: 'Messaging config saved' });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// POST /settings/whatsapp-test — send a test WhatsApp to a number the admin
// enters, so they can confirm their Meta/Twilio setup before relying on it.
router.post('/whatsapp-test', authenticate, requireAdmin, async (req, res) => {
  try {
    const { to } = req.body;
    if (!to) return res.status(400).json({ error: 'Enter a phone number to send the test to' });
    const { rows } = await db.query('SELECT school_id, name, twilio_config FROM schools WHERE school_id=$1', [req.user.schoolId]);
    const { sendWhatsApp } = require('../services/automationScheduler');
    const ok = await sendWhatsApp(rows[0], to,
      `Test message from ${rows[0]?.name || 'SmartGenX'} — your WhatsApp configuration works!`);
    if (!ok) return res.status(400).json({ error: 'Send failed — check the server log for the provider error (wrong token, unapproved template, or number not on WhatsApp).' });
    res.json({ message: 'Test message sent — check the phone' });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// GET /settings/activities — returns dashboard activities list for this school
router.get('/activities', authenticate, requireAdmin, async (req, res) => {
  try {
    // Guard: column may not exist on older DB. Use a safe query.
    const { rows } = await db.query(
      "SELECT activities FROM schools WHERE school_id=$1",
      [req.user.schoolId]
    );
    const activities = rows[0]?.activities || [];
    res.json({ activities });
  } catch (err) {
    // Column doesn't exist yet — return empty list (no 500)
    if (err.code === '42703') return res.json({ activities: [] });
    res.status(500).json({ error: err.message });
  }
});

// PUT /settings/activities — save dashboard activities list
router.put('/activities', authenticate, requireAdmin, async (req, res) => {
  try {
    const { activities } = req.body;
    if (!Array.isArray(activities)) return res.status(400).json({ error: 'activities must be an array' });
    await db.query(
      'UPDATE schools SET activities=$1 WHERE school_id=$2',
      [JSON.stringify(activities), req.user.schoolId]
    );
    res.json({ activities });
  } catch (err) {
    // Column doesn't exist yet — silently succeed (migration pending)
    if (err.code === '42703') return res.json({ activities: req.body.activities });
    res.status(400).json({ error: err.message });
  }
});

router.post('/backup', authenticate, requireAdmin, async (req, res) => {
  try {
    const schoolId = req.user.schoolId;
    const tables = ['students','teachers','admins','fees','marks','attendances','homeworks','announcements','reminders','report_templates'];
    const backup = {};
    for (const table of tables) {
      const { rows } = await db.query(`SELECT * FROM ${table} WHERE school_id=$1`, [schoolId]);
      backup[table] = rows;
    }
    res.set('Content-Type', 'application/json');
    res.set('Content-Disposition', `attachment; filename=backup-${schoolId}-${Date.now()}.json`);
    res.send(JSON.stringify(backup, null, 2));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
