const router = require('express').Router();
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate } = require('../middleware/auth');
const { inClause, classFilter, classScope, isClassAssigned, isSubjectAssigned } = require('../services/sqlHelpers');

const checkPermission = (req, res, next) => {
  const { role, permissions } = req.user;
  if (role === 'admin' || role === 'superadmin') return next();
  if (role === 'teacher') {
    if (!permissions?.marks) return res.status(403).json({ error: 'Marks access disabled by admin', blocked: true });
    return next();
  }
  res.status(403).json({ error: 'Access denied' });
};

router.get('/', authenticate, checkPermission, async (req, res) => {
  try {
    const { class: cls, subject, term, studentId } = req.query;
    let q = 'SELECT * FROM marks WHERE school_id=$1';
    const params = [req.user.schoolId]; let i = 2;
    if (cls) {
      const scopedClass = classFilter(cls, i);
      q += ` AND ${scopedClass.clause}`;
      params.push(...scopedClass.params);
      i = scopedClass.next;
    }
    if (subject)   { q += ` AND subject=$${i++}`;    params.push(subject); }
    if (term)      { q += ` AND term=$${i++}`;       params.push(term); }
    if (studentId) { q += ` AND student_id=$${i++}`; params.push(studentId); }
    // Fail closed: no subject assignment means no marks records are visible.
    if (req.user.role === 'teacher' &&
        (!Array.isArray(req.user.assignedSubjects) || req.user.assignedSubjects.length === 0 ||
         !Array.isArray(req.user.assignedClasses) || req.user.assignedClasses.length === 0)) {
      return res.json([]);
    }
    if (req.user.role === 'teacher') {
      const { sql, next } = inClause(req.user.assignedSubjects, i);
      q += ` AND subject IN ${sql}`; params.push(...req.user.assignedSubjects); i = next;
      const scoped = classScope(req.user.assignedClasses, i);
      q += ` AND ${scoped.clause}`; params.push(...scoped.params); i = scoped.next;
    }
    q += ' ORDER BY class';
    const { rows } = await db.query(q, params);
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, checkPermission, async (req, res) => {
  try {
    const b = req.body;
    const studentId = b.studentId || b.student_id;

    if (!studentId) return res.status(400).json({ error: 'Student is required.' });
    // Never trust the class supplied by the browser. Resolve the student inside
    // the authenticated school and use the student's canonical class/section.
    const { rows: studentRows } = await db.query(
      'SELECT id, class, section FROM students WHERE id=$1 AND school_id=$2',
      [studentId, req.user.schoolId]
    );
    const student = studentRows[0];
    if (!student) return res.status(404).json({ error: 'Student not found in this school.' });
    const canonicalClass = String(student.class || '').trim();
    const canonicalClassSection = [canonicalClass, String(student.section || '').trim()].filter(Boolean).join('-');
    if (b.class != null && ![canonicalClass, canonicalClassSection].includes(String(b.class).trim())) {
      return res.status(400).json({ error: 'Selected class does not match the student record.' });
    }
    if (b.section != null && String(b.section).trim() !== String(student.section || '').trim()) {
      return res.status(400).json({ error: 'Selected section does not match the student record.' });
    }
    const studentClass = student.class;
    const studentSection = student.section;
    // Validation: marks must be numeric, non-negative, and not exceed the max.
    const max = Number(b.maxMarks ?? b.max_marks);
    const obtained = Number(b.marksObtained ?? b.marks_obtained);
    if (b.marksObtained != null || b.marks_obtained != null) {
      if (!Number.isFinite(obtained) || obtained < 0) {
        return res.status(400).json({ error: 'Marks obtained must be a non-negative number.' });
      }
      if (Number.isFinite(max) && max > 0 && obtained > max) {
        return res.status(400).json({ error: `Marks obtained (${obtained}) cannot exceed maximum marks (${max}).` });
      }
    }

    // §8 — server-side authorization: a teacher may only enter marks for a
    // subject (and, when classes are assigned, a class) the Admin gave them.
    if (req.user.role === 'teacher') {
      if (!isSubjectAssigned(req.user.assignedSubjects, b.subject)) {
        return res.status(403).json({
          error: `You are not assigned to the subject "${b.subject || '?'}". Contact your admin.`,
          code: 'NOT_ASSIGNED',
        });
      }
      if (!isClassAssigned(req.user.assignedClasses, studentClass, studentSection)) {
        return res.status(403).json({
          error: `You are not assigned to class ${studentClass || '?'}${studentSection ? '-' + studentSection : ''}. Contact your admin.`,
          code: 'NOT_ASSIGNED',
        });
      }
    }

    const { rows: existing } = await db.query(
      'SELECT * FROM marks WHERE school_id=$1 AND student_id=$2 AND subject=$3 AND term=$4',
      [req.user.schoolId, studentId, b.subject, b.term]
    );
    if (existing[0]) {
      if (existing[0].is_locked) return res.status(403).json({ error: 'Marks are locked by admin' });
      const { rows } = await db.query(
        `UPDATE marks SET class=$1, section=$2, max_marks=$3, marks_obtained=$4, grade=$5,
         remarks=$6, academic_year=$7, entered_by=$8 WHERE id=$9 RETURNING *`,
        [studentClass, studentSection, b.maxMarks ?? b.max_marks, b.marksObtained ?? b.marks_obtained,
         b.grade, b.remarks, b.academicYear||b.academic_year, req.user.id, existing[0].id]
      );
      return res.json(normalize(rows[0]));
    }
    const { rows } = await db.query(
      `INSERT INTO marks (school_id, student_id, class, section, subject, term, max_marks,
        marks_obtained, grade, remarks, academic_year, entered_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [req.user.schoolId, studentId, studentClass, studentSection, b.subject, b.term,
       b.maxMarks ?? b.max_marks, b.marksObtained ?? b.marks_obtained,
       b.grade, b.remarks, b.academicYear||b.academic_year, req.user.id]
    );
    if (req.user.role === 'teacher') {
      const { rows: t } = await db.query('SELECT activity_log FROM teachers WHERE id=$1', [req.user.id]);
      const log = [...(t[0]?.activity_log || []),
        { action: `Entered marks for ${b.subject}`, timestamp: new Date().toISOString() }];
      await db.query('UPDATE teachers SET activity_log=$1 WHERE id=$2', [JSON.stringify(log), req.user.id]);
    }
    res.status(201).json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// PATCH /:id — admin edit marks by ID (bypasses lock for admin overrides)
router.patch('/:id', authenticate, async (req, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'superadmin')
    return res.status(403).json({ error: 'Admin only' });
  try {
    const b = req.body;
    const { rows } = await db.query(
      `UPDATE marks SET
        marks_obtained=$1, max_marks=$2, subject=$3, term=$4, grade=$5, remarks=$6,
        entered_by=$7
       WHERE id=$8 AND school_id=$9 RETURNING *`,
      [b.marksObtained ?? b.marks_obtained, b.maxMarks ?? b.max_marks,
       b.subject, b.term, b.grade, b.remarks,
       req.user.id, req.params.id, req.user.schoolId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.patch('/:id/lock', authenticate, async (req, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'superadmin')
    return res.status(403).json({ error: 'Admin only' });
  try {
    // accept both 'locked' and 'isLocked' from the frontend
    const locked = req.body.locked ?? req.body.isLocked;
    const { rows } = await db.query(
      'UPDATE marks SET is_locked=$1 WHERE id=$2 AND school_id=$3 RETURNING *',
      [locked, req.params.id, req.user.schoolId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    if (locked === true || locked === 'true') {
      try {
        const mark = rows[0];
        const { rows: students } = await db.query(
          'SELECT id, name, parent_phone FROM students WHERE id=$1 AND school_id=$2',
          [mark.student_id, req.user.schoolId]
        );
        const student = students[0];
        if (student && student.parent_phone) {
          const messaging = require('../services/messaging');
          await messaging.sendSchoolMessage({
            schoolId: req.user.schoolId, eventType: 'examResult',
            recipient: { mobile: student.parent_phone, name: student.name, entityId: student.id },
            variables: { student: student.name, subject: mark.subject, term: mark.term,
              marks: mark.marks_obtained, maxMarks: mark.max_marks, grade: mark.grade || '', remarks: mark.remarks || '' },
            entityId: student.id,
            period: [mark.term, mark.subject, mark.academic_year || ''].join(':'),
            referenceId: mark.id, actor: req.user.username || req.user.id,
          });
        }
      } catch (notifyError) { console.warn('[Marks] Result notification failed:', notifyError.message); }
    }
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.delete('/:id', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  try {
    await db.query('DELETE FROM marks WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
