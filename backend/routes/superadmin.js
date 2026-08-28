const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireRole } = require('../middleware/auth');
const { buildSet } = require('../services/db');

const requireSuperAdmin = requireRole('superadmin');

router.get('/schools', authenticate, requireSuperAdmin, async (req, res) => {
  try {
    const { rows } = await db.query('SELECT * FROM schools ORDER BY created_at DESC');
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/schools', authenticate, requireSuperAdmin, async (req, res) => {
  try {
    const { name, schoolId, address, board, principalName, email, phone, plan, subscriptionExpiry, adminUsername, adminPassword } = req.body;
    // No license key / activation — the school is created ACTIVE and can log in immediately.
    const { rows: schoolRows } = await db.query(
      `INSERT INTO schools (school_id, name, address, board, principal_name, email, phone, plan, subscription_expiry, is_active, payment_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [schoolId, name, address, board, principalName, email, phone, plan||'basic',
       subscriptionExpiry ? new Date(subscriptionExpiry) : null, true, 'active']
    );
    const passwordHash = await bcrypt.hash(adminPassword || 'Admin@123', 10);
    await db.query('INSERT INTO admins (name, username, password_hash, role, school_id) VALUES ($1,$2,$3,$4,$5)',
      [principalName||name, adminUsername||'admin', passwordHash, 'admin', schoolId]);
    res.status(201).json({ school: normalize(schoolRows[0]) });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.put('/schools/:schoolId', authenticate, requireSuperAdmin, async (req, res) => {
  try {
    const b = req.body;
    const updateData = {};
    const map = { name:'name', address:'address', board:'board', principalName:'principal_name',
      email:'email', phone:'phone', plan:'plan', isActive:'is_active',
      subscriptionExpiry:'subscription_expiry', studentCount:'student_count' };
    for (const [camel, snake] of Object.entries(map)) {
      if (b[camel] !== undefined) updateData[snake] = b[camel];
    }
    const built = buildSet(updateData);
    if (!built) return res.json({});
    const { rows } = await db.query(
      `UPDATE schools SET ${built.sets} WHERE school_id=$${built.next} RETURNING *`,
      [...built.vals, req.params.schoolId]
    );
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.delete('/schools/:schoolId', authenticate, requireSuperAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM schools WHERE school_id=$1', [req.params.schoolId]);
    res.json({ message: 'School deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/schools/:schoolId/teachers', authenticate, requireSuperAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT id, name, username, assigned_classes, assigned_subjects, is_active, last_login FROM teachers WHERE school_id=$1 ORDER BY name',
      [req.params.schoolId]
    );
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/stats', authenticate, requireSuperAdmin, async (req, res) => {
  try {
    const { rows: schools } = await db.query('SELECT * FROM schools');
    const now = new Date();
    const totalSchools   = schools.length;
    const activeSchools  = schools.filter(s => s.is_active).length;
    const totalStudents  = schools.reduce((sum, s) => sum + (s.student_count || 0), 0);
    const expiringSoon   = schools.filter(s => {
      const days = (new Date(s.subscription_expiry) - now) / (1000 * 60 * 60 * 24);
      return days <= 30 && days > 0;
    }).length;
    res.json({ totalSchools, activeSchools, totalStudents, expiringSoon });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Login security (section 21) ─────────────────────────────────────────────
const USER_TYPE_TABLE = { superadmin: 'super_admins', admin: 'admins', teacher: 'teachers' };

// GET /superadmin/security/login-activity — failed + successful login history.
router.get('/security/login-activity', authenticate, requireSuperAdmin, async (req, res) => {
  try {
    const { schoolId, username, limit } = req.query;
    const clauses = [];
    const params = [];
    if (schoolId) { params.push(schoolId); clauses.push(`school_id=$${params.length}`); }
    if (username) { params.push(username); clauses.push(`username=$${params.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(Math.min(Number(limit) || 100, 500));
    const { rows } = await db.query(
      `SELECT * FROM login_activity ${where} ORDER BY created_at DESC LIMIT $${params.length}`,
      params
    );
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /superadmin/security/locked-accounts — currently locked admins/teachers/super admins.
router.get('/security/locked-accounts', authenticate, requireSuperAdmin, async (req, res) => {
  try {
    const results = [];
    for (const [userType, table] of Object.entries(USER_TYPE_TABLE)) {
      const cols = table === 'admins' || table === 'teachers'
        ? 'id, username, school_id, failed_login_attempts, locked_until, last_failed_login, last_login_ip'
        : 'id, username, failed_login_attempts, locked_until, last_failed_login, last_login_ip';
      const { rows } = await db.query(`SELECT ${cols} FROM ${table} WHERE account_locked=$1`, [true]);
      rows.forEach(r => results.push({ userType, ...normalize(r) }));
    }
    res.json(results);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /superadmin/security/unlock — manually unlock an account.
router.post('/security/unlock', authenticate, requireSuperAdmin, async (req, res) => {
  try {
    const { userType, id } = req.body;
    const table = USER_TYPE_TABLE[userType];
    if (!table || !id) return res.status(400).json({ error: 'userType and id are required' });

    const { rows } = await db.query(
      `UPDATE ${table} SET failed_login_attempts=$1, account_locked=$2, locked_until=$3 WHERE id=$4 RETURNING username, school_id`,
      [0, false, null, id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Account not found' });

    await db.query(
      'INSERT INTO login_activity (school_id, user_type, username, ip, success, reason) VALUES ($1,$2,$3,$4,$5,$6)',
      [rows[0].school_id || null, userType, rows[0].username, null, true, 'unlocked_by_superadmin']
    );
    res.json({ message: 'Account unlocked' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
