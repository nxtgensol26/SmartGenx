/**
 * Sync API — docs §4.2. Mounted at /api/sync.
 * Serves both directions: Teacher→Admin (LAN) and Admin→Central (internet).
 * Authenticated; push is additionally role-gated (a teacher device cannot push
 * tables it does not own — enforce in ROLE_TABLES below).
 */
const router = require('express').Router();
const { db } = require('../services/dbRouter');
const { authenticate, requireTeacher } = require('../middleware/auth');
const { applyEnvelope, collectChanges } = require('../services/sync/engine');

// Which roles may push which tables (defence in depth — docs §7.3/§8).
// Explicit safelist: any role not listed here (e.g. 'parent') pushes nothing,
// rather than falling through to "allowed" by default.
const ROLE_TABLES = {
  teacher: new Set(['attendances', 'marks', 'homeworks']),
  admin:   null, // null = all syncable tables
  superadmin: null,
};

function canPush(role, tbl) {
  if (!(role in ROLE_TABLES)) return false;
  const allowed = ROLE_TABLES[role];
  return allowed === null ? true : allowed.has(tbl);
}

// Sync is staff-only device machinery (teacher/admin/superadmin) — never
// reachable by the read-only parent portal role, even in defense-in-depth.
router.use(authenticate, requireTeacher);

// Device handshake: validate/register device, return server clock + cursor.
router.post('/handshake', async (req, res) => {
  try {
    const { deviceId, deviceName, platform } = req.body;
    if (deviceId) {
      // Reject revoked devices (device registration / revocation — docs §8).
      const { rows } = await db.query('SELECT * FROM devices WHERE id=$1', [deviceId]);
      if (rows[0] && rows[0].revoked) return res.status(403).json({ error: 'Device revoked' });
      await db.query(
        `INSERT INTO devices (id, school_id, name, platform, user_id, last_seen)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO UPDATE SET last_seen=EXCLUDED.last_seen, name=EXCLUDED.name`,
        [deviceId, req.user.schoolId || null, deviceName || null, platform || null,
         req.user.id || req.user.userId || null, new Date().toISOString()]
      );
    }
    res.json({ serverTime: new Date().toISOString(), schemaVersion: 1, schoolId: req.user.schoolId });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Push a batch of envelopes → apply with LWW.
router.post('/push', async (req, res) => {
  try {
    const envelopes = Array.isArray(req.body.envelopes) ? req.body.envelopes : [];
    let applied = 0, conflicts = 0, rejected = 0;
    const results = [];
    for (const env of envelopes) {
      if (!canPush(req.user.role, env.tbl)) { rejected++; results.push({ pk: env.pk, status: 'rejected' }); continue; }
      const r = await applyEnvelope(db, { ...env, origin: env.origin || req.user.deviceId || req.user.id });
      if (r.status === 'applied') applied++;
      else if (r.status === 'conflict') conflicts++;
      results.push({ pk: env.pk, status: r.status });
    }
    res.json({ applied, conflicts, rejected, results });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Pull changes since the caller's cursor.
router.get('/pull', async (req, res) => {
  try {
    const since = Number(req.query.since || 0);
    const limit = Math.min(Number(req.query.limit || 500), 1000);
    // Scope a teacher/admin pull to their own school.
    const schoolId = req.user.role === 'superadmin' ? null : req.user.schoolId;
    const changes = await collectChanges(db, since, limit, schoolId);
    const cursor = changes.length ? changes[changes.length - 1].rev : since;
    res.json({ changes, cursor, count: changes.length });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
