const router = require('express').Router();
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate } = require('../middleware/auth');
const { uploadDocument, handleUploadError } = require('../middleware/upload');
const { inClause, classFilter, classScope, isClassAssigned, isSubjectAssigned } = require('../services/sqlHelpers');

// §16 — a teacher may only read/assign/edit/delete homework for a class and
// subject the admin actually gave them. Never trust
// the class/subject in the request body. Admins/superadmins skip this.
function teacherHomeworkGuard(req, cls, section, subject) {
  if (req.user.role !== 'teacher') return null;
  if (!isClassAssigned(req.user.assignedClasses, cls, section)) {
    return `You are not assigned to class ${cls || '?'}${section ? '-' + section : ''}. Contact your admin.`;
  }
  if (!Array.isArray(req.user.assignedSubjects) || req.user.assignedSubjects.length === 0 ||
      !subject || !isSubjectAssigned(req.user.assignedSubjects, subject)) {
    return `You are not assigned to the subject "${subject || '?'}". Contact your admin.`;
  }
  return null;
}
const { notify } = require('../services/notify');

const upload = uploadDocument('homework');

const checkPermission = (req, res, next) => {
  const { role, permissions } = req.user;
  if (role === 'admin' || role === 'superadmin') return next();
  if (role === 'teacher') {
    if (!permissions?.homework) return res.status(403).json({ error: 'Homework access disabled by admin', blocked: true });
    return next();
  }
  res.status(403).json({ error: 'Access denied' });
};

router.get('/', authenticate, checkPermission, async (req, res) => {
  try {
    const { class: cls, subject } = req.query;
    let q = 'SELECT * FROM homeworks WHERE school_id=$1';
    const params = [req.user.schoolId]; let i = 2;
    if (cls) {
      const scopedClass = classFilter(cls, i);
      q += ` AND ${scopedClass.clause}`;
      params.push(...scopedClass.params);
      i = scopedClass.next;
    }
    if (subject) { q += ` AND subject=$${i++}`; params.push(subject); }
    // Fail closed: no class assignment means no homework records are visible.
    if (req.user.role === 'teacher' &&
        (!Array.isArray(req.user.assignedClasses) || req.user.assignedClasses.length === 0 ||
         !Array.isArray(req.user.assignedSubjects) || req.user.assignedSubjects.length === 0)) {
      return res.json([]);
    }
    if (req.user.role === 'teacher') {
      const { clause, params: sp, next } = classScope(req.user.assignedClasses, i);
      q += ` AND ${clause}`; params.push(...sp); i = next;
      const subjects = inClause(req.user.assignedSubjects, i);
      q += ` AND subject IN ${subjects.sql}`;
      params.push(...req.user.assignedSubjects);
      i = subjects.next;
    }
    q += ' ORDER BY created_at DESC';
    const { rows } = await db.query(q, params);
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, checkPermission, upload.single('file'), handleUploadError, async (req, res) => {
  try {
    const b = req.body;
    if (!b.class) return res.status(400).json({ error: 'Class is required.' });

    // Resolve class-section selectors (for example "9-A") to the canonical
    // student class and section before storing or notifying parents.
    const { rows: classRows } = await db.query(
      `SELECT DISTINCT class, section FROM students
       WHERE school_id=$1 AND (class=$2 OR (COALESCE(class,'') || '-' || COALESCE(section,''))=$2)`,
      [req.user.schoolId, String(b.class).trim()]
    );
    const directClassRows = classRows.filter(row => String(row.class || '').trim() === String(b.class).trim());
    let resolvedClass, resolvedSection;
    if (b.section) {
      const match = directClassRows.find(row => String(row.section || '').trim() === String(b.section).trim());
      if (!match) return res.status(400).json({ error: 'Selected class and section do not exist in this school.' });
      resolvedClass = match.class;
      resolvedSection = match.section;
    } else if (directClassRows.length) {
      resolvedClass = directClassRows[0].class;
      resolvedSection = null; // selecting a whole class covers every section
    } else if (classRows.length === 1) {
      resolvedClass = classRows[0].class;
      resolvedSection = classRows[0].section;
    } else if (!classRows.length && req.user.role !== 'teacher') {
      // Admins may prepare homework for a newly created class before students
      // are enrolled. Teacher writes remain fail-closed without a resolvable class.
      resolvedClass = String(b.class).trim();
      resolvedSection = b.section || null;
    } else {
      return res.status(400).json({ error: 'Select a valid class or an exact class-section.' });
    }

    const denied = teacherHomeworkGuard(req, resolvedClass, resolvedSection, b.subject);
    if (denied) return res.status(403).json({ error: denied, code: 'NOT_ASSIGNED' });
    const fileUrl = req.file ? `/uploads/homework/${req.file.filename}` : null;
    const { rows } = await db.query(
      `INSERT INTO homeworks (school_id, class, section, subject, title, description, due_date, file_url, assigned_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [req.user.schoolId, resolvedClass, resolvedSection, b.subject, b.title, b.description,
       b.dueDate||b.due_date||null, fileUrl, req.user.id]
    );
    if (req.user.role === 'teacher') {
      const { rows: t } = await db.query('SELECT activity_log FROM teachers WHERE id=$1', [req.user.id]);
      const log = [...(t[0]?.activity_log || []),
        { action: `Assigned homework: ${b.title}`, timestamp: new Date().toISOString() }];
      await db.query('UPDATE teachers SET activity_log=$1 WHERE id=$2', [JSON.stringify(log), req.user.id]);
    }
    // In-app notification (always) + WhatsApp to the class's parents (best-effort).
    notify(req.user.schoolId, 'homework', 'Homework Assigned',
      `${b.subject || ''} — "${b.title}" for Class ${b.class}${b.dueDate ? `, due ${b.dueDate}` : ''}`.trim(), 'all');
    notifyHomeworkParents(req.user.schoolId, rows[0]); // fire-and-forget
    res.status(201).json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// When homework is assigned, WhatsApp every parent in that class the details.
// Best-effort — never blocks or fails the assignment. Uses the same per-school
// WhatsApp config (Meta Cloud API / Twilio) as the other automations.
async function notifyHomeworkParents(schoolId, hw) {
  try {
    const { rows: schoolRows } = await db.query(
      'SELECT school_id, name, twilio_config FROM schools WHERE school_id=$1', [schoolId]);
    const school = schoolRows[0];
    if (!school) return;
    const { rows: students } = await db.query(
      "SELECT id, name, class, parent_phone, parent_whats_app FROM students WHERE school_id=$1 AND class=$2 AND is_active=true" +
        (hw.section ? ' AND section=$3' : ''),
      hw.section ? [schoolId, hw.class, hw.section] : [schoolId, hw.class]);
    const smsMessaging = require('../services/messaging');
    try {
      await smsMessaging.sendSchoolMessage({
        schoolId, eventType: 'studentNotice',
        recipients: students.filter(s => s.parent_phone).map(s => ({
          mobile: s.parent_phone, name: s.name, entityId: s.id,
          vars: { student: s.name, class: s.class || hw.class, subject: hw.subject || '',
            title: hw.title, homework: hw.title, dueDate: hw.due_date || '', description: hw.description || '' },
        })),
        referenceId: hw.id, period: String(hw.id), actor: 'teacher',
      });
    } catch (smsError) {
      console.warn('[Homework] parent SMS failed:', smsError.message);
    }
    const recipients = students.filter(s => s.parent_whats_app);
    if (!recipients.length) return;
    const { sendWhatsApp } = require('../services/automationScheduler');
    const due = hw.due_date ? new Date(hw.due_date).toLocaleDateString('en-IN') : null;
    for (const s of recipients) {
      try {
        await sendWhatsApp(school, s.parent_whats_app,
          `New homework — ${school.name || 'School'}\n` +
          `Class ${hw.class}${hw.subject ? ` · ${hw.subject}` : ''}\n` +
          `${hw.title}${hw.description ? `\n${hw.description}` : ''}` +
          `${due ? `\nDue: ${due}` : ''}`);
      } catch (whatsAppError) {
        console.warn(`[Homework] WhatsApp failed for student ${s.id}:`, whatsAppError.message);
      }
    }
  } catch (err) {
    console.warn('[Homework] parent WhatsApp failed:', err.message);
  }
}

router.put('/:id', authenticate, checkPermission, async (req, res) => {
  try {
    const b = req.body;
    if (req.user.role === 'teacher') {
      // Must be assigned to BOTH the existing homework's class and the new one.
      const { rows: ex } = await db.query(
        'SELECT class, section, subject FROM homeworks WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
      if (!ex[0]) return res.status(404).json({ error: 'Not found' });
      const d1 = teacherHomeworkGuard(req, ex[0].class, ex[0].section, ex[0].subject);
      const d2 = teacherHomeworkGuard(req, b.class, b.section, b.subject);
      if (d1 || d2) return res.status(403).json({ error: d1 || d2, code: 'NOT_ASSIGNED' });
    }
    const { rows } = await db.query(
      `UPDATE homeworks SET class=$1, section=$2, subject=$3, title=$4, description=$5, due_date=$6
       WHERE id=$7 AND school_id=$8 RETURNING *`,
      [b.class, b.section, b.subject, b.title, b.description,
       b.dueDate||b.due_date||null, req.params.id, req.user.schoolId]
    );
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.patch('/:id/submission', authenticate, checkPermission, async (req, res) => {
  try {
    const { studentId, status } = req.body;
    const { rows: hwRows } = await db.query('SELECT * FROM homeworks WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    if (!hwRows[0]) return res.status(404).json({ error: 'Not found' });
    if (req.user.role === 'teacher' && !isClassAssigned(req.user.assignedClasses, hwRows[0].class, hwRows[0].section)) {
      return res.status(403).json({ error: 'You are not assigned to this class.', code: 'NOT_ASSIGNED' });
    }
    const submissions = [...(hwRows[0].submissions || [])];
    const idx = submissions.findIndex(s => s.studentId === studentId);
    const entry = { studentId, status, submittedAt: status === 'done' ? new Date().toISOString() : null };
    if (idx >= 0) submissions[idx] = entry; else submissions.push(entry);
    // FIX #5: include school_id in WHERE for defence-in-depth
    const { rows } = await db.query(
      'UPDATE homeworks SET submissions=$1 WHERE id=$2 AND school_id=$3 RETURNING *',
      [JSON.stringify(submissions), req.params.id, req.user.schoolId]
    );
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.delete('/:id', authenticate, checkPermission, async (req, res) => {
  try {
    if (req.user.role === 'teacher') {
      const { rows: ex } = await db.query(
        'SELECT class, section FROM homeworks WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
      if (!ex[0]) return res.status(404).json({ error: 'Not found' });
      if (!isClassAssigned(req.user.assignedClasses, ex[0].class, ex[0].section)) {
        return res.status(403).json({ error: 'You are not assigned to this class.', code: 'NOT_ASSIGNED' });
      }
    }
    await db.query('DELETE FROM homeworks WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
