const router = require('express').Router();
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { generateReportCard } = require('../services/pdfGenerator');

router.get('/templates', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query('SELECT * FROM report_templates WHERE school_id=$1', [req.user.schoolId]);
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/templates/:classId', authenticate, requireAdmin, async (req, res) => {
  try {
    let { rows } = await db.query(
      'SELECT * FROM report_templates WHERE school_id=$1 AND class_id=$2',
      [req.user.schoolId, req.params.classId]
    );
    if (!rows[0]) {
      const r = await db.query("SELECT * FROM report_templates WHERE school_id=$1 AND class_id='default'", [req.user.schoolId]);
      rows = r.rows;
    }
    res.json(normalize(rows[0]) || {});
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/templates', authenticate, requireAdmin, async (req, res) => {
  try {
    const b = req.body;
    const classId = b.classId || b.class_id;
    const { rows: existing } = await db.query(
      'SELECT id FROM report_templates WHERE school_id=$1 AND class_id=$2',
      [req.user.schoolId, classId]
    );
    const payload = {
      header_fields:   JSON.stringify(b.headerFields  || b.header_fields  || {}),
      student_fields:  JSON.stringify(b.studentFields || b.student_fields || {}),
      subjects:        JSON.stringify(b.subjects || []),
      grading_type:    b.gradingType || b.grading_type || 'percentage',
      custom_grades:   JSON.stringify(b.customGrades || b.custom_grades || []),
      show_remarks:    b.showRemarks !== undefined ? b.showRemarks : true,
      default_remarks: b.defaultRemarks || b.default_remarks || null,
      signatures:      JSON.stringify(b.signatures || {}),
      watermark:       b.watermark || null,
      footer_text:     b.footerText || b.footer_text || null,
      header_color:    b.headerColor || b.header_color || null,
      font_size:       b.fontSize || b.font_size || null,
      last_updated:    new Date(),
    };

    let rows;
    if (existing[0]) {
      const sets = Object.keys(payload).map((k, i) => `"${k}"=$${i+1}`).join(',');
      const vals = [...Object.values(payload), existing[0].id];
      const r = await db.query(`UPDATE report_templates SET ${sets} WHERE id=$${vals.length} RETURNING *`, vals);
      rows = r.rows;
    } else {
      const cols = ['school_id', 'class_id', ...Object.keys(payload)];
      const placeholders = cols.map((_, i) => `$${i+1}`).join(',');
      const vals = [req.user.schoolId, classId, ...Object.values(payload)];
      const r = await db.query(`INSERT INTO report_templates (${cols.join(',')}) VALUES (${placeholders}) RETURNING *`, vals);
      rows = r.rows;
    }
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.delete('/templates/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM report_templates WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/generate/:studentId', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows: sRows } = await db.query('SELECT * FROM students WHERE id=$1 AND school_id=$2', [req.params.studentId, req.user.schoolId]);
    if (!sRows[0]) return res.status(404).json({ error: 'Student not found' });
    const student = sRows[0];
    const term = req.body.term || 'Term 1';

    const { rows: marksData } = await db.query(
      'SELECT * FROM marks WHERE school_id=$1 AND student_id=$2 AND term=$3',
      [req.user.schoolId, student.id, term]
    );

    let { rows: tmplRows } = await db.query(
      'SELECT * FROM report_templates WHERE school_id=$1 AND class_id=$2',
      [req.user.schoolId, student.class]
    );
    if (!tmplRows[0]) {
      const r = await db.query("SELECT * FROM report_templates WHERE school_id=$1 AND class_id='default'", [req.user.schoolId]);
      tmplRows = r.rows;
    }
    const template = tmplRows[0] || { header_fields:{}, student_fields:{}, subjects:[], signatures:{}, show_remarks:true, grading_type:'percentage' };

    // Always resolve the school profile server-side from the schools table —
    // never trust a client-supplied schoolProfile (that's how "School ID"
    // used to leak onto printed report cards instead of the real name).
    const { rows: schoolRows } = await db.query('SELECT * FROM schools WHERE school_id=$1', [req.user.schoolId]);
    const school = normalize(schoolRows[0]) || {};
    const schoolProfile = {
      name: school.name || 'School',
      logo: school.logo || '',
      address: school.address || '',
      phone: school.phone || '',
      email: school.email || '',
      academicYear: school.academicYear || '',
      board: school.board || '',
    };

    const pdfBuffer = generateReportCard(normalize(student), normalizeAll(marksData), normalize(template), schoolProfile);
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', `attachment; filename=report-${student.name}.pdf`);
    res.send(Buffer.from(pdfBuffer));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
