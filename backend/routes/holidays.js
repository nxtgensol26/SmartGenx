const router = require('express').Router();
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireAdmin } = require('../middleware/auth');

// Anyone authenticated can view holidays for their school (used by attendance pages)
router.get('/', authenticate, async (req, res) => {
  try {
    const { from, to, year } = req.query;
    let q = 'SELECT * FROM holidays WHERE school_id=$1';
    const params = [req.user.schoolId];
    let i = 2;
    if (from) { q += ` AND date >= $${i++}`; params.push(from); }
    if (to)   { q += ` AND date <= $${i++}`; params.push(to);   }
    if (year && !from && !to) {
      q += ` AND date >= $${i++} AND date <= $${i++}`;
      params.push(`${year}-01-01`, `${year}-12-31`);
    }
    q += ' ORDER BY date ASC';
    const { rows } = await db.query(q, params);
    res.json(normalizeAll(rows));
  } catch (err) {
    if (err.code === '42P01') return res.json([]); // table missing — empty list
    res.status(500).json({ error: err.message });
  }
});

router.post('/', authenticate, requireAdmin, async (req, res) => {
  try {
    const { date, name, type, description } = req.body;
    if (!date || !name) return res.status(400).json({ error: 'date and name are required' });
    const { rows } = await db.query(
      `INSERT INTO holidays (school_id, date, name, type, description)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (school_id, date) DO UPDATE
         SET name=EXCLUDED.name, type=EXCLUDED.type, description=EXCLUDED.description
       RETURNING *`,
      [req.user.schoolId, date, name, type || 'holiday', description || null]
    );
    // Notify parents when the admin publishes a holiday.
    try {
      const messaging = require('../services/messaging');
      const { rows: students } = await db.query(
        'SELECT id, name, class, parent_phone FROM students WHERE school_id=$1 AND is_active=true AND parent_phone IS NOT NULL',
        [req.user.schoolId]
      );
      await messaging.sendSchoolMessage({
        schoolId: req.user.schoolId,
        eventType: 'holidayNotice',
        recipients: students.map(s => ({ mobile: s.parent_phone, name: s.name, entityId: s.id,
          vars: { student: s.name, class: s.class || '', holiday: rows[0].name, date: rows[0].date, description: rows[0].description || '' } })),
        referenceId: rows[0].id,
        period: String(rows[0].date),
        actor: req.user.username || req.user.id,
      });
    } catch (notifyError) {
      console.warn('[Holidays] SMS Horizon notification failed:', notifyError.message);
    }
    res.status(201).json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.put('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const { date, name, type, description } = req.body;
    const { rows } = await db.query(
      `UPDATE holidays SET date=$1, name=$2, type=$3, description=$4
       WHERE id=$5 AND school_id=$6 RETURNING *`,
      [date, name, type || 'holiday', description || null, req.params.id, req.user.schoolId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM holidays WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
