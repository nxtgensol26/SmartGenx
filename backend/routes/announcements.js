const router = require('express').Router();
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireAdmin, requireTeacher } = require('../middleware/auth');

// FIX #3: Superadmin now only sees system-wide announcements (school_id IS NULL),
// NOT announcements belonging to individual schools.
router.get('/', authenticate, requireTeacher, async (req, res) => {
  try {
    let q, params;
    if (req.user.role === 'superadmin') {
      // Superadmin sees only system announcements they created (school_id IS NULL)
      q = `SELECT * FROM announcements
           WHERE school_id IS NULL AND (scheduled_at IS NULL OR scheduled_at <= $1)
           ORDER BY created_at DESC LIMIT 50`;
      params = [new Date()];
    } else {
      q = `SELECT * FROM announcements
           WHERE school_id=$1 AND (scheduled_at IS NULL OR scheduled_at <= $2)
           ORDER BY created_at DESC LIMIT 50`;
      params = [req.user.schoolId, new Date()];
    }
    const { rows } = await db.query(q, params);
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// FIX #4: Superadmin system announcements (school_id=null) are intentional
// but restricted to superadmin role. School admins always get their own school_id stamped.
router.post('/', authenticate, requireAdmin, async (req, res) => {
  try {
    const b = req.body;
    // Superadmin creates system-wide broadcasts (school_id=null).
    // School admins can only create announcements for their own school.
    const schoolId = req.user.role === 'superadmin' ? null : req.user.schoolId;
    if (!schoolId && req.user.role !== 'superadmin')
      return res.status(403).json({ error: 'Access denied' });

    const { rows } = await db.query(
      `INSERT INTO announcements
         (school_id, title, body, audience, target_class, is_urgent, scheduled_at, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [schoolId, b.title, b.body, b.audience||'all',
       b.targetClass||b.target_class||null,
       b.isUrgent||b.is_urgent||false,
       b.scheduledAt||b.scheduled_at||null,
       req.user.id]
    );
    // Send SMS Horizon notice only for school announcements that are live now.
    // Scheduled announcements are handled when they become visible; never send early.
    if (schoolId && ['all', 'class', 'students'].includes(rows[0].audience) && !rows[0].scheduled_at) {
      try {
        const messaging = require('../services/messaging');
        const target = rows[0].audience === 'class' && rows[0].target_class
          ? { type: 'class', class: rows[0].target_class } : { type: 'all' };
        const { rows: students } = await db.query(
          'SELECT id, name, class, parent_phone FROM students WHERE school_id=$1 AND is_active=true' +
          (target.type === 'class' ? ' AND class=$2' : ''),
          target.type === 'class' ? [schoolId, target.class] : [schoolId]
        );
        await messaging.sendSchoolMessage({
          schoolId,
          eventType: 'generalNotice',
          recipients: students.filter(s => s.parent_phone).map(s => ({
            mobile: s.parent_phone, name: s.name, entityId: s.id,
            vars: { title: rows[0].title, notice: rows[0].title, message: rows[0].body || '', student: s.name, class: s.class || '' },
          })),
          referenceId: rows[0].id,
          period: String(rows[0].id),
          actor: req.user.username || req.user.id,
        });
      } catch (notifyError) {
        console.warn('[Announcements] SMS Horizon notification failed:', notifyError.message);
      }
    }
    res.status(201).json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.put('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const b = req.body;
    const { rows } = await db.query(
      `UPDATE announcements
       SET title=$1, body=$2, audience=$3, target_class=$4, is_urgent=$5, scheduled_at=$6
       WHERE id=$7 AND school_id=$8 RETURNING *`,
      [b.title, b.body, b.audience,
       b.targetClass||b.target_class||null,
       b.isUrgent||b.is_urgent,
       b.scheduledAt||b.scheduled_at||null,
       req.params.id, req.user.schoolId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    await db.query(
      'DELETE FROM announcements WHERE id=$1 AND school_id=$2',
      [req.params.id, req.user.schoolId]
    );
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
