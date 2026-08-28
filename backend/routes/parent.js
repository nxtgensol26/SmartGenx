const router = require('express').Router();
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireParent } = require('../middleware/auth');

// GET /api/parent/dashboard — read-only summary of the linked child.
// Every query is scoped to req.user.studentId + req.user.schoolId (both come
// from the signed JWT, not from a client-supplied param) so a parent account
// can never see another student's data.
router.get('/dashboard', authenticate, requireParent, async (req, res) => {
  try {
    const { studentId, schoolId } = req.user;
    if (!studentId) return res.status(400).json({ error: 'No linked student on this account' });

    const { rows: studentRows } = await db.query(
      `SELECT id, name, roll_no, class, section, admission_no, photo, dob, gender,
              parent_name, parent_phone, previous_school
       FROM students WHERE id=$1 AND school_id=$2`,
      [studentId, schoolId]
    );
    const student = studentRows[0];
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const { rows: fees } = await db.query(
      `SELECT id, term, fee_type, total_due, total_paid, balance, status, due_date, academic_year
       FROM fees WHERE student_id=$1 AND school_id=$2 ORDER BY created_at DESC`,
      [studentId, schoolId]
    );

    const { rows: attendance } = await db.query(
      `SELECT date, status FROM attendances WHERE student_id=$1 AND school_id=$2 ORDER BY date DESC LIMIT 30`,
      [studentId, schoolId]
    );

    const { rows: marks } = await db.query(
      `SELECT subject, term, max_marks, marks_obtained, grade, remarks
       FROM marks WHERE student_id=$1 AND school_id=$2 ORDER BY term, subject`,
      [studentId, schoolId]
    );

    const presentDays = attendance.filter(a => a.status === 'present').length;
    const attendancePercentage = attendance.length ? Math.round((presentDays / attendance.length) * 100) : null;

    res.json({
      student: normalize(student),
      fees: normalizeAll(fees),
      attendance: { recent: normalizeAll(attendance), presentDays, totalDays: attendance.length, percentage: attendancePercentage },
      marks: normalizeAll(marks),
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
