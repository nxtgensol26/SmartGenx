const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { uploadLogo, handleUploadError } = require('../middleware/upload');
const { loginRules, registerRules } = require('../middleware/validate');
const { authenticate, requireAdmin } = require('../middleware/auth');

const sign = (payload) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '12h' });

// ── Brute-force lockout (section 21) ────────────────────────────────────────
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 2 * 60 * 60 * 1000; // 2 hours
const LOCKOUT_MESSAGE = 'Too many failed login attempts. Your account has been temporarily locked for 2 hours. Please try again later or contact the administrator.';

const clientIp = (req) => (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim();

const logLoginActivity = async (schoolId, userType, username, ip, success, reason) => {
  try {
    await db.query(
      'INSERT INTO login_activity (school_id, user_type, username, ip, success, reason) VALUES ($1,$2,$3,$4,$5,$6)',
      [schoolId || null, userType, username, ip || null, success, reason]
    );
  } catch (err) { console.error('[Auth] Failed to log login activity:', err.message); }
};

// True while the account is locked. Auto-unlocks once locked_until has passed
// (caller must persist that via maybeAutoUnlock before relying on this).
const isCurrentlyLocked = (user) => {
  if (!user.account_locked) return false;
  if (!user.locked_until) return true;
  return new Date(user.locked_until) > new Date();
};

// If the lock has expired, clear it (and reset the counter — a fresh 2h
// window starts from zero rather than continuing to count against the
// account that's now allowed to try again).
const maybeAutoUnlock = async (table, user) => {
  if (user.account_locked && user.locked_until && new Date(user.locked_until) <= new Date()) {
    await db.query(
      `UPDATE ${table} SET failed_login_attempts=$1, account_locked=$2, locked_until=$3 WHERE id=$4`,
      [0, false, null, user.id]
    );
    user.account_locked = false;
    user.locked_until = null;
    user.failed_login_attempts = 0;
  }
};

// Increment the failed counter; lock the account once it reaches the
// threshold. Returns true if this failure just triggered a new lock.
const registerFailedAttempt = async (table, user) => {
  const attempts = (user.failed_login_attempts || 0) + 1;
  const justLocked = attempts >= MAX_FAILED_ATTEMPTS && !user.account_locked;
  const lockedUntil = attempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCKOUT_MS) : null;
  await db.query(
    `UPDATE ${table} SET failed_login_attempts=$1, account_locked=$2, locked_until=$3, last_failed_login=$4 WHERE id=$5`,
    [attempts, attempts >= MAX_FAILED_ATTEMPTS, lockedUntil, new Date(), user.id]
  );
  return justLocked;
};

// Reset lockout state on a successful login and record last_login/IP.
const clearFailedAttempts = async (table, id, ip) => {
  await db.query(
    `UPDATE ${table} SET failed_login_attempts=$1, account_locked=$2, locked_until=$3, last_login=$4, last_login_ip=$5 WHERE id=$6`,
    [0, false, null, new Date(), ip || null, id]
  );
};

const LOCKED_RESPONSE = { status: 423, body: { error: LOCKOUT_MESSAGE, code: 'ACCOUNT_LOCKED' } };

// Looks up one candidate table (super_admins / admins / teachers) and applies
// the full lockout lifecycle. Returns { user } on success, { status, body }
// to send straight to the client, or { notFound: true } when no account
// exists with this identity in this table — the caller decides whether/how
// to log that case, so a username checked against multiple tables (the
// admin→teacher fallthrough) doesn't produce one spurious "invalid
// credentials" audit entry per table that simply has no such account.
async function verifyCredentials({ table, userType, username, password, schoolId, ip, whereClause, whereParams }) {
  const { rows } = await db.query(`SELECT * FROM ${table} WHERE ${whereClause}`, whereParams);
  const user = rows[0];
  if (!user) return { status: 401, body: { error: 'Invalid credentials' }, notFound: true };

  await maybeAutoUnlock(table, user);

  if (isCurrentlyLocked(user)) {
    await logLoginActivity(schoolId, userType, username, ip, false, 'locked');
    return LOCKED_RESPONSE;
  }

  const passwordOk = await bcrypt.compare(password, user.password_hash);
  if (!passwordOk) {
    const justLocked = await registerFailedAttempt(table, user);
    await logLoginActivity(schoolId, userType, username, ip, false, justLocked ? 'locked' : 'invalid_credentials');
    if (justLocked) return LOCKED_RESPONSE;
    return { status: 401, body: { error: 'Invalid credentials' } };
  }

  return { user };
}

// When the login form leaves School ID blank, figure out which school this
// username belongs to by scanning the tenant tables. A school admin/teacher/
// parent should not have to know their internal School ID to sign in — the
// desktop app is single-school, so the username is unambiguous there. Returns
// the school_id, null (no such username anywhere), or 'AMBIGUOUS' (the same
// username exists in more than one school — then we ask for the School ID).
async function resolveSchoolByUsername(username) {
  const schools = new Set();
  for (const table of ['admins', 'teachers', 'parents']) {
    const { rows } = await db.query(
      `SELECT DISTINCT school_id FROM ${table} WHERE username=$1`, [username]
    );
    rows.forEach((r) => { if (r.school_id) schools.add(r.school_id); });
  }
  if (schools.size === 0) return null;
  if (schools.size > 1) return 'AMBIGUOUS';
  return [...schools][0];
}

// POST /api/auth/login
router.post('/login', ...loginRules, async (req, res) => {
  const { username, password } = req.body;
  let { schoolId } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
  const ip = clientIp(req);

  try {
    if (!schoolId) {
      // 1) Try platform superadmin (no school).
      const result = await verifyCredentials({
        table: 'super_admins', userType: 'superadmin', username, password, schoolId: null, ip,
        whereClause: 'username=$1', whereParams: [username],
      });
      if (result.user) {
        const user = result.user;
        await clearFailedAttempts('super_admins', user.id, ip);
        await logLoginActivity(null, 'superadmin', username, ip, true, 'ok');
        return res.json({
          token: sign({ id: user.id, username: user.username, role: 'superadmin' }),
          user: { id: user.id, _id: user.id, name: user.name, username: user.username, role: 'superadmin' },
        });
      }
      // A real superadmin with a wrong password / locked account → surface that.
      if (result.status && !result.notFound) return res.status(result.status).json(result.body);

      // 2) Not a superadmin — resolve the school from the username so a school
      //    admin/teacher/parent can sign in without typing their School ID.
      const resolved = await resolveSchoolByUsername(username);
      if (resolved === 'AMBIGUOUS') {
        return res.status(400).json({
          error: 'This username exists at more than one school. Please enter your School ID.',
          code: 'SCHOOL_ID_REQUIRED',
        });
      }
      if (!resolved) {
        await logLoginActivity(null, 'admin', username, ip, false, 'invalid_credentials');
        return res.status(401).json({ error: 'Invalid credentials' });
      }
      schoolId = resolved; // fall through to the school admin/teacher/parent flow
    }

    // Admin login
    const adminResult = await verifyCredentials({
      table: 'admins', userType: 'admin', username, password, schoolId, ip,
      whereClause: 'username=$1 AND school_id=$2', whereParams: [username, schoolId],
    });
    if (adminResult.user) {
      const adminUser = adminResult.user;
      // Deactivated admin/cashier accounts cannot sign in (their data stays intact).
      if (adminUser.is_active === false || adminUser.is_active === 0) {
        await logLoginActivity(schoolId, 'admin', username, ip, false, 'inactive');
        return res.status(403).json({ error: 'This account is inactive. Contact your administrator.' });
      }
      // No license/activation gate — a valid admin credential logs in directly.
      // We still load the school row for its plan (used for feature flags).
      const { rows: schoolRows } = await db.query(
        'SELECT plan FROM schools WHERE school_id=$1', [schoolId]
      );
      const school = schoolRows[0];
      if (!school) return res.status(404).json({ error: 'School not found' });

      await clearFailedAttempts('admins', adminUser.id, ip);
      // The admins table holds both 'admin' and 'cashier' — honour the stored role
      // so the token carries the real role (never trust a client-supplied role).
      const role = adminUser.role === 'cashier' ? 'cashier' : 'admin';
      await logLoginActivity(schoolId, role, username, ip, true, 'ok');
      const plan = school.plan || 'starter';
      return res.json({
        token: sign({ id: adminUser.id, username: adminUser.username, role, schoolId, plan }),
        user: { id: adminUser.id, _id: adminUser.id, name: adminUser.name, username: adminUser.username, role, schoolId, plan },
      });
    }

    // Teacher login
    const teacherResult = await verifyCredentials({
      table: 'teachers', userType: 'teacher', username, password, schoolId, ip,
      whereClause: 'username=$1 AND school_id=$2', whereParams: [username, schoolId],
    });
    if (teacherResult.user) {
      const teacherUser = teacherResult.user;
      // The teacher's own active flag is honoured (admin can disable a teacher).
      // No school-level license/payment gate.
      if (!teacherUser.is_active) return res.status(403).json({ error: 'Account is inactive. Contact admin.' });

      const activityLog = [...(teacherUser.activity_log || []),
        { action: 'Logged in', timestamp: new Date().toISOString() }];
      await db.query('UPDATE teachers SET activity_log=$1 WHERE id=$2',
        [JSON.stringify(activityLog), teacherUser.id]);
      await clearFailedAttempts('teachers', teacherUser.id, ip);
      await logLoginActivity(schoolId, 'teacher', username, ip, true, 'ok');
      return res.json({
        token: sign({
          id: teacherUser.id, username: teacherUser.username, role: 'teacher',
          schoolId, permissions: teacherUser.permissions,
          assignedClasses: teacherUser.assigned_classes,
          assignedSubjects: teacherUser.assigned_subjects,
        }),
        user: {
          id: teacherUser.id, _id: teacherUser.id, name: teacherUser.name,
          username: teacherUser.username, role: 'teacher', schoolId,
          permissions: teacherUser.permissions,
          assignedClasses: teacherUser.assigned_classes,
          assignedSubjects: teacherUser.assigned_subjects,
        },
      });
    }

    // Parent login (minimal read-only stub, section 16)
    const parentResult = await verifyCredentials({
      table: 'parents', userType: 'parent', username, password, schoolId, ip,
      whereClause: 'username=$1 AND school_id=$2', whereParams: [username, schoolId],
    });
    if (parentResult.user) {
      const parentUser = parentResult.user;
      if (!parentUser.is_active) return res.status(403).json({ error: 'Account is inactive. Contact your school admin.' });

      await clearFailedAttempts('parents', parentUser.id, ip);
      await logLoginActivity(schoolId, 'parent', username, ip, true, 'ok');
      return res.json({
        token: sign({
          id: parentUser.id, username: parentUser.username, role: 'parent',
          schoolId, studentId: parentUser.student_id,
        }),
        user: {
          id: parentUser.id, _id: parentUser.id, name: parentUser.name,
          username: parentUser.username, role: 'parent', schoolId,
          studentId: parentUser.student_id,
        },
      });
    }

    // Neither admin, teacher, nor parent matched — surface the most specific outcome.
    if (adminResult.status === 423 || teacherResult.status === 423 || parentResult.status === 423) {
      return res.status(423).json(LOCKED_RESPONSE.body);
    }
    // No account with this username exists in any table for this school —
    // log it once (not once per table probed).
    if (adminResult.notFound && teacherResult.notFound && parentResult.notFound) {
      await logLoginActivity(schoolId, 'admin', username, ip, false, 'invalid_credentials');
    }
    res.status(401).json({ error: 'Invalid credentials' });
  } catch (err) {
    console.error('[Auth]', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/register
router.post('/register', uploadLogo.single('logo'), handleUploadError, ...registerRules, async (req, res) => {
  const { schoolName, schoolId, principalName, email, phone, address, board, city, country,
          adminName, adminUsername, adminPassword } = req.body;
  if (!schoolName || !schoolId || !adminName || !adminUsername || !adminPassword)
    return res.status(400).json({ error: 'Required fields missing' });

  const idClean = schoolId.toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!idClean) return res.status(400).json({ error: 'Invalid school ID' });

  try {
    // The DB has UNIQUE(school_id) — let the constraint enforce uniqueness
    // atomically. We catch error code 23505 (unique_violation) below.
    //
    // No license/activation: the school is created ACTIVE and can log in
    // immediately. (The license-key / activation system was removed.)
    const logo = req.file ? `/uploads/logos/${req.file.filename}` : null;
    const fullAddress = [address, city, country].filter(Boolean).join(', ');
    const plan = 'premium';

    await db.query(
      `INSERT INTO schools
         (school_id, name, principal_name, email, phone, address, board, logo,
          plan, is_active, payment_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [idClean, schoolName, principalName, email, phone, fullAddress, board, logo,
       plan, true, 'active']
    );

    const passwordHash = await bcrypt.hash(adminPassword, 10);
    await db.query(
      'INSERT INTO admins (name, username, password_hash, role, school_id) VALUES ($1,$2,$3,$4,$5)',
      [adminName, adminUsername, passwordHash, 'admin', idClean]
    );

    res.json({
      message: 'School registered! You can now sign in.',
      schoolId: idClean,
    });
  } catch (err) {
    // Catch a duplicate School ID on BOTH Postgres (23505) and SQLite
    // (SQLITE_CONSTRAINT_UNIQUE / "UNIQUE constraint failed") — show a clear message.
    if (err.code === '23505' || err.code === 'SQLITE_CONSTRAINT_UNIQUE'
        || /UNIQUE constraint failed/i.test(err.message || '')) {
      return res.status(409).json({
        error: 'This School ID is already registered. Please sign in, or choose a different School ID.',
      });
    }
    console.error('[Register]', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// POST /api/auth/seed-demo
router.post('/seed-demo', async (req, res) => {
  try {
    const { rows: sa } = await db.query("SELECT id FROM super_admins WHERE username='superadmin'");
    if (!sa.length) {
      const h = await bcrypt.hash('Admin@123', 10);
      await db.query("INSERT INTO super_admins (username, password_hash, name) VALUES ('superadmin',$1,'NxtGenSol Admin')", [h]);
    }

    const demoId = 'demo_school';
    const { rows: sc } = await db.query('SELECT id FROM schools WHERE school_id=$1', [demoId]);
    if (!sc.length) {
      await db.query(
        `INSERT INTO schools
           (school_id, name, principal_name, email, phone, address, board,
            license_key, plan, subscription_expiry, is_active, payment_status)
         VALUES ($1,'Demo School','Demo Principal','demo@smartgenx.com','9999999999',
                 'Demo City','CBSE','TRIAL-DEMO-000','premium',$2,true,'active')`,
        [demoId, new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)]
      );
    } else {
      // Ensure existing demo school is always active
      await db.query(
        "UPDATE schools SET is_active=true, payment_status='active' WHERE school_id=$1", [demoId]
      );
    }

    const { rows: da } = await db.query("SELECT id FROM admins WHERE username='demo_admin' AND school_id=$1", [demoId]);
    if (!da.length) {
      const h = await bcrypt.hash('Demo@123', 10);
      await db.query('INSERT INTO admins (name, username, password_hash, role, school_id) VALUES ($1,$2,$3,$4,$5)',
        ['Demo Admin', 'demo_admin', h, 'admin', demoId]);
    }

    const { rows: dt } = await db.query("SELECT id FROM teachers WHERE username='demo_teacher' AND school_id=$1", [demoId]);
    if (!dt.length) {
      const h = await bcrypt.hash('Demo@123', 10);
      await db.query(
        `INSERT INTO teachers (name, username, password_hash, school_id, assigned_classes, assigned_subjects, is_active, permissions)
         VALUES ($1,$2,$3,$4,$5,$6,true,$7)`,
        ['Demo Teacher', 'demo_teacher', h, demoId,
          JSON.stringify(['10-A']), JSON.stringify(['Mathematics']),
          JSON.stringify({ attendance: true, marks: true, homework: true })]
      );
    }

    const { rows: dcash } = await db.query("SELECT id FROM admins WHERE username='demo_cashier' AND school_id=$1", [demoId]);
    if (!dcash.length) {
      const h = await bcrypt.hash('Demo@123', 10);
      await db.query('INSERT INTO admins (name, username, password_hash, role, school_id) VALUES ($1,$2,$3,$4,$5)',
        ['Demo Cashier', 'demo_cashier', h, 'cashier', demoId]);
    }

    res.json({
      message: 'Demo accounts ready',
      accounts: [
        { role: 'superadmin', schoolId: '',       username: 'superadmin',    password: 'Admin@123' },
        { role: 'admin',      schoolId: demoId,   username: 'demo_admin',    password: 'Demo@123' },
        { role: 'teacher',    schoolId: demoId,   username: 'demo_teacher',  password: 'Demo@123' },
        { role: 'cashier',    schoolId: demoId,   username: 'demo_cashier',  password: 'Demo@123' },
      ],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/seed-superadmin
router.post('/seed-superadmin', async (req, res) => {
  try {
    const { rows } = await db.query("SELECT id FROM super_admins WHERE username='superadmin'");
    if (rows.length) return res.status(409).json({ error: 'Already exists' });
    const h = await bcrypt.hash('Admin@123', 10);
    await db.query("INSERT INTO super_admins (username, password_hash, name) VALUES ('superadmin',$1,'NxtGenSol Admin')", [h]);
    res.json({ message: 'Super admin seeded. Username: superadmin, Password: Admin@123' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Staff management (admin creates additional admin / cashier accounts) ──────
// These live in the `admins` table with a `role` of 'admin' or 'cashier'. The
// school is ALWAYS taken from the authenticated admin's token — never the
// client — so an admin can only create staff inside their own school.
const STAFF_ROLES = ['admin', 'cashier'];

// GET /api/auth/staff — list this school's admin + cashier accounts.
router.get('/staff', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT id, name, username, role, is_active, last_login, created_at FROM admins WHERE school_id=$1 ORDER BY created_at',
      [req.user.schoolId]
    );
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/auth/staff — create an admin or cashier in the caller's school.
router.post('/staff', authenticate, requireAdmin, async (req, res) => {
  try {
    const { name, username, password } = req.body;
    const role = STAFF_ROLES.includes(req.body.role) ? req.body.role : 'cashier';
    if (!name || !username || !password) {
      return res.status(400).json({ error: 'Name, username and password are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const { rows } = await db.query(
      'INSERT INTO admins (name, username, password_hash, role, school_id) VALUES ($1,$2,$3,$4,$5) RETURNING id, name, username, role, created_at',
      [name, username, passwordHash, role, req.user.schoolId]
    );
    res.status(201).json(normalize(rows[0]));
  } catch (err) {
    if (err.code === '23505' || /UNIQUE constraint failed/i.test(err.message || '')) {
      return res.status(409).json({ error: 'A user with this username already exists in this school' });
    }
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/auth/staff/:id — edit a staff account: name, role, password reset,
// and activate/deactivate. Scoped to the caller's school; can't touch superadmins.
router.patch('/staff/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const b = req.body;
    const sets = [];
    const params = [];
    let i = 1;
    if (b.name !== undefined)     { sets.push(`name=$${i++}`);     params.push(b.name); }
    if (b.role !== undefined && STAFF_ROLES.includes(b.role)) { sets.push(`role=$${i++}`); params.push(b.role); }
    if (b.isActive !== undefined) { sets.push(`is_active=$${i++}`); params.push(!!b.isActive); }
    if (b.password) {
      if (String(b.password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
      sets.push(`password_hash=$${i++}`); params.push(await bcrypt.hash(b.password, 10));
    }
    if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
    params.push(req.params.id, req.user.schoolId);
    const { rows } = await db.query(
      `UPDATE admins SET ${sets.join(', ')} WHERE id=$${i++} AND school_id=$${i++}
       RETURNING id, name, username, role, is_active, last_login, created_at`,
      params
    );
    if (!rows[0]) return res.status(404).json({ error: 'Staff account not found' });
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// DELETE /api/auth/staff/:id — remove a staff account (never your own).
router.delete('/staff/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    if (req.params.id === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own account' });
    }
    const { rows } = await db.query(
      'DELETE FROM admins WHERE id=$1 AND school_id=$2 RETURNING id',
      [req.params.id, req.user.schoolId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Staff account not found' });
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
