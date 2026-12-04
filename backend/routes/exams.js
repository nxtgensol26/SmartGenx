const router = require('express').Router();
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireAdmin, requireTeacher } = require('../middleware/auth');

router.get('/', authenticate, requireTeacher, async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT * FROM exams WHERE school_id=$1 ORDER BY start_date ASC',
      [req.user.schoolId]
    );
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireAdmin, async (req, res) => {
  try {
    const { name, examType, description, startDate, endDate, class: cls } = req.body;
    if (!name) return res.status(400).json({ error: 'Exam name required' });
    const { rows } = await db.query(
      `INSERT INTO exams (school_id, name, exam_type, description, start_date, end_date, class, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [req.user.schoolId, name, examType||null, description||null,
       startDate||null, endDate||null, cls||null, req.user.id]
    );
    // Notify the selected class when the admin creates an exam schedule.
    try {
      const messaging = require('../services/messaging');
      let q = 'SELECT id, name, class, parent_phone FROM students WHERE school_id=$1 AND is_active=true AND parent_phone IS NOT NULL';
      const params = [req.user.schoolId];
      if (cls) { q += ' AND class=$2'; params.push(cls); }
      const { rows: students } = await db.query(q, params);
      await messaging.sendSchoolMessage({
        schoolId: req.user.schoolId, eventType: 'examSchedule',
        recipients: students.map(s => ({ mobile: s.parent_phone, name: s.name, entityId: s.id,
          vars: { student: s.name, exam: rows[0].name, examType: rows[0].exam_type || '',
            startDate: rows[0].start_date || '', endDate: rows[0].end_date || '', description: rows[0].description || '' } })),
        referenceId: rows[0].id, period: String(rows[0].id), actor: req.user.username || req.user.id,
      });
    } catch (notifyError) { console.warn('[Exams] Schedule notification failed:', notifyError.message); }
    res.status(201).json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.put('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const { name, examType, description, startDate, endDate, class: cls } = req.body;
    const { rows } = await db.query(
      `UPDATE exams SET name=$1, exam_type=$2, description=$3, start_date=$4, end_date=$5, class=$6
       WHERE id=$7 AND school_id=$8 RETURNING *`,
      [name, examType||null, description||null, startDate||null, endDate||null,
       cls||null, req.params.id, req.user.schoolId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// FIX #1 & #2: verify exam belongs to this school before touching timetable
router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    // Confirm exam ownership first — prevents cross-school timetable deletion
    const { rows: examRows } = await db.query(
      'SELECT id FROM exams WHERE id=$1 AND school_id=$2',
      [req.params.id, req.user.schoolId]
    );
    if (!examRows[0]) return res.status(404).json({ error: 'Not found' });

    await db.query('DELETE FROM exam_timetable WHERE exam_id=$1', [req.params.id]);
    await db.query('DELETE FROM exams WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// FIX #1: timetable GET now verifies exam belongs to requesting school
router.get('/:id/timetable', authenticate, requireTeacher, async (req, res) => {
  try {
    // Confirm exam belongs to this school before returning its timetable
    const { rows: examRows } = await db.query(
      'SELECT id FROM exams WHERE id=$1 AND school_id=$2',
      [req.params.id, req.user.schoolId]
    );
    if (!examRows[0]) return res.json([]); // silently return empty — no info leakage

    const { rows } = await db.query(
      'SELECT * FROM exam_timetable WHERE exam_id=$1 ORDER BY day, period',
      [req.params.id]
    );
    res.json(normalizeAll(rows));
  } catch (err) { res.json([]); }
});

// FIX #2: timetable POST also verifies exam ownership before delete+insert
router.post('/:id/timetable', authenticate, requireAdmin, async (req, res) => {
  try {
    const { entries = [] } = req.body;

    // Confirm exam belongs to this school
    const { rows: examRows } = await db.query(
      'SELECT id FROM exams WHERE id=$1 AND school_id=$2',
      [req.params.id, req.user.schoolId]
    );
    if (!examRows[0]) return res.status(404).json({ error: 'Not found' });

    await db.query('DELETE FROM exam_timetable WHERE exam_id=$1', [req.params.id]);
    for (const e of entries) {
      await db.query(
        'INSERT INTO exam_timetable (exam_id, school_id, day, period, subject, time, invigilator) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [req.params.id, req.user.schoolId, e.day, e.period, e.subject||null, e.time||null, e.invigilator||null]
      );
    }
    // Notify parents with the final subject-wise timetable after it is saved.
    try {
      const messaging = require('../services/messaging');
      const { rows: examRows } = await db.query('SELECT id, name, class, start_date, end_date FROM exams WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
      const { rows: students } = await db.query(
        'SELECT id, name, class, parent_phone FROM students WHERE school_id=$1 AND is_active=true AND parent_phone IS NOT NULL' +
        (examRows[0]?.class ? ' AND class=$2' : ''),
        examRows[0]?.class ? [req.user.schoolId, examRows[0].class] : [req.user.schoolId]
      );
      const timetableText = entries.map(e => [e.day, e.period, e.subject, e.time].filter(Boolean).join(' - ')).join('; ');
      if (examRows[0] && students.length) await messaging.sendSchoolMessage({
        schoolId: req.user.schoolId, eventType: 'examReminder',
        recipients: students.map(s => ({ mobile: s.parent_phone, name: s.name, entityId: s.id,
          vars: { student: s.name, exam: examRows[0].name, timetable: timetableText,
            startDate: examRows[0].start_date || '', endDate: examRows[0].end_date || '' } })),
        referenceId: req.params.id,
        period: String(req.params.id) + ':timetable:' + new Date().toISOString().slice(0, 10),
        actor: req.user.username || req.user.id,
      });
    } catch (notifyError) { console.warn('[Exams] Timetable notification failed:', notifyError.message); }
    res.json({ saved: entries.length });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

module.exports = router;
