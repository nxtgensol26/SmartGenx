const router = require('express').Router();
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate } = require('../middleware/auth');
const { classFilter, classScope, isClassAssigned } = require('../services/sqlHelpers');
const { formatDate } = require('../services/dateFormat');

const checkPermission = (req, res, next) => {
  const { role, permissions } = req.user;
  if (role === 'admin' || role === 'superadmin') return next();
  if (role === 'teacher') {
    if (!permissions?.attendance) return res.status(403).json({ error: 'Attendance access disabled by admin', blocked: true });
    return next();
  }
  res.status(403).json({ error: 'Access denied' });
};

router.get('/', authenticate, checkPermission, async (req, res) => {
  try {
    const { class: cls, date, month, year, studentId } = req.query;
    let q = 'SELECT * FROM attendances WHERE school_id=$1';
    const params = [req.user.schoolId]; let i = 2;
    if (cls) {
      const scopedClass = classFilter(cls, i);
      q += ` AND ${scopedClass.clause}`;
      params.push(...scopedClass.params);
      i = scopedClass.next;
    }
    if (studentId) { q += ` AND student_id=$${i++}`; params.push(studentId); }
    if (date) {
      q += ` AND date=$${i++}`; params.push(date);
    } else if (month && year) {
      const from = `${year}-${String(month).padStart(2,'0')}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const to = `${year}-${String(month).padStart(2,'0')}-${lastDay}`;
      q += ` AND date>=$${i++} AND date<=$${i++}`; params.push(from, to);
    }
    // Fail closed: an unassigned teacher must never receive school-wide attendance.
    if (req.user.role === 'teacher' && (!Array.isArray(req.user.assignedClasses) || req.user.assignedClasses.length === 0)) {
      return res.json([]);
    }
    // Teachers see attendance for their assigned classes only (not the whole school).
    if (req.user.role === 'teacher') {
      const { clause, params: sp, next } = classScope(req.user.assignedClasses, i);
      q += ` AND ${clause}`; params.push(...sp); i = next;
    }
    q += ' ORDER BY date DESC';
    const { rows } = await db.query(q, params);
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/bulk', authenticate, checkPermission, async (req, res) => {
  try {
    const { records } = req.body;
    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ error: 'No attendance records provided' });
    }

    // Resolve every student inside the authenticated school before writing.
    // The browser-supplied class/section is never an authorization source.
    const verifiedRecords = [];
    for (const record of records) {
      const studentId = record.studentId || record.student_id;
      if (!studentId) return res.status(400).json({ error: 'Every attendance row must include a student.' });
      const { rows: studentRows } = await db.query(
        'SELECT id, class, section FROM students WHERE id=$1 AND school_id=$2',
        [studentId, req.user.schoolId]
      );
      const student = studentRows[0];
      if (!student) return res.status(404).json({ error: 'A selected student was not found in this school.' });
      if (req.user.role === 'teacher' && !isClassAssigned(req.user.assignedClasses, student.class, student.section)) {
        return res.status(403).json({
          error: `You are not assigned to class ${student.class || '?'}${student.section ? '-' + student.section : ''}. Contact your admin.`,
          code: 'NOT_ASSIGNED',
        });
      }
      verifiedRecords.push({
        ...record,
        studentId: student.id,
        class: student.class,
        section: student.section,
      });
    }

    // Block marking attendance on holidays (silently — not an error, just skip)
    if (verifiedRecords[0]?.date) {
      try {
        const { rows: hol } = await db.query(
          'SELECT 1 FROM holidays WHERE school_id=$1 AND date=$2 LIMIT 1',
          [req.user.schoolId, verifiedRecords[0].date]
        );
        if (hol[0]) return res.status(409).json({ error: 'This date is marked as a holiday — attendance cannot be recorded.', code: 'HOLIDAY' });
      } catch { /* table may not exist yet */ }
    }
    const results = [];
    for (const r of verifiedRecords) {
      const { rows } = await db.query(
        `INSERT INTO attendances (student_id, school_id, class, section, date, status, remark, marked_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (student_id, date) DO UPDATE
           SET status=EXCLUDED.status, remark=EXCLUDED.remark, marked_by=EXCLUDED.marked_by
         RETURNING *`,
        [r.studentId, req.user.schoolId, r.class, r.section, r.date, r.status, r.remark, req.user.id]
      );
      results.push(normalize(rows[0]));
    }
    if (req.user.role === 'teacher') {
      const { rows: t } = await db.query('SELECT activity_log FROM teachers WHERE id=$1', [req.user.id]);
      const log = [...(t[0]?.activity_log || []),
        { action: `Marked attendance on ${formatDate(new Date())}`, timestamp: new Date().toISOString() }];
      await db.query('UPDATE teachers SET activity_log=$1 WHERE id=$2', [JSON.stringify(log), req.user.id]);
    }
    // SMS Horizon: notify absent students' parents after attendance is saved.
    // One provider call handles the class in batches; each recipient has its own idempotency key.
    try {
      const messaging = require('../services/messaging');
      const absent = results.filter(r => String(r.status).toLowerCase() === 'absent');
      const recipients = [];
      for (const row of absent) {
        const studentId = row.student_id || row.studentId;
        const { rows: studentRows } = await db.query(
          'SELECT id, name, class, section, parent_phone FROM students WHERE id=$1 AND school_id=$2',
          [studentId, req.user.schoolId]
        );
        const student = studentRows[0];
        if (!student || !student.parent_phone) continue;
        recipients.push({
          mobile: student.parent_phone, name: student.name, entityId: student.id,
          vars: { student: student.name, class: [student.class, student.section].filter(Boolean).join('-'),
            date: row.date || records[0].date, status: 'ABSENT', school: req.user.schoolId },
        });
      }
      if (recipients.length) await messaging.sendSchoolMessage({
        schoolId: req.user.schoolId, eventType: 'attendance', recipients,
        period: String(verifiedRecords[0].date || new Date().toISOString().slice(0, 10)),
        actor: req.user.username || req.user.id,
      });
    } catch (notifyError) {
      console.warn('[Attendance] SMS Horizon notification failed:', notifyError.message);
    }
    res.json(results);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/stats/:studentId', authenticate, checkPermission, async (req, res) => {
  try {
    const { month, year } = req.query;
    let q = 'SELECT status FROM attendances WHERE student_id=$1 AND school_id=$2';
    const params = [req.params.studentId, req.user.schoolId]; let i = 3;
    if (month && year) {
      const from = `${year}-${String(month).padStart(2,'0')}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const to = `${year}-${String(month).padStart(2,'0')}-${lastDay}`;
      q += ` AND date>=$${i++} AND date<=$${i++}`; params.push(from, to);
    }
    // Attendance statistics are student-specific too: enforce the same class
    // boundary as the attendance list, and fail closed for unassigned teachers.
    if (req.user.role === 'teacher') {
      if (!Array.isArray(req.user.assignedClasses) || req.user.assignedClasses.length === 0) {
        return res.json({ total: 0, present: 0, absent: 0, leave: 0, percentage: 0 });
      }
      const { clause, params: scopeParams, next } = classScope(req.user.assignedClasses, i);
      q += ` AND ${clause}`;
      params.push(...scopeParams);
      i = next;
    }
    const { rows } = await db.query(q, params);
    const total   = rows.length;
    const present = rows.filter(r => r.status === 'present').length;
    const absent  = rows.filter(r => r.status === 'absent').length;
    const leave   = rows.filter(r => r.status === 'leave').length;
    const percentage = total > 0 ? Math.round((present / total) * 100) : 0;
    res.json({ total, present, absent, leave, percentage });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
