const router = require('express').Router();
const path = require('path');
const fs = require('fs');
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireAdmin, requireTeacher, requireStaff, requireCashier } = require('../middleware/auth');
const { buildSet } = require('../services/db');
const { uploadPhoto, uploadSecureDocument, handleUploadError, SECURE_UPLOAD_BASE } = require('../middleware/upload');
const { studentRules, validId } = require('../middleware/validate');
const { classFilter, classScope } = require('../services/sqlHelpers');
const { notify } = require('../services/notify');

const upload = uploadPhoto('students');
const docUpload = uploadSecureDocument('students');

// Section 8/10: doc_type -> whether it's one of the mandatory admission documents.
// (Birth certificate and parent/guardian Aadhaar removed per client request —
// only the student's own Aadhaar and photo are mandatory; TC stays optional.)
const MANDATORY_DOC_TYPES = new Set(['student_aadhaar', 'photo']);
const VALID_DOC_TYPES = new Set([...MANDATORY_DOC_TYPES, 'transfer_certificate']);

// Duplicate-PEN on both Postgres (23505) and SQLite ("UNIQUE constraint failed").
const isDuplicatePen = (err) =>
  (err.code === '23505' || err.code === 'SQLITE_CONSTRAINT_UNIQUE' || /UNIQUE constraint failed/i.test(err.message || ''))
  && /pen_no/i.test(err.message || err.constraint || '');

// POST /api/students/bulk-import
router.post('/bulk-import', authenticate, requireAdmin, async (req, res) => {
  try {
    const { students, skipDuplicates } = req.body;
    const results = { inserted: 0, skipped: 0, errors: [] };
    for (const s of students) {
      try {
        const rollNo = s.rollNo || s.roll_no;
        const { rows: existing } = await db.query(
          'SELECT id FROM students WHERE school_id=$1 AND roll_no=$2 AND class=$3',
          [req.user.schoolId, rollNo, s.class]
        );
        const aadhaarNo = s.aadhaarNo || s.aadhaar_no || null;
        const penNo = s.penNo || s.pen_no || null;
        if (existing.length) {
          if (skipDuplicates) { results.skipped++; continue; }
          await db.query('UPDATE students SET name=$1, section=$2 WHERE id=$3',
            [s.name, s.section, existing[0].id]);
          results.inserted++;
        } else {
          const prevDues = Number(s.previousDues ?? s.previous_dues ?? s.prevDues ?? 0) || 0;
          const currentDue = Number(s.currentDue ?? s.current_due ?? 0) || 0;
          const dob = (typeof s.dob === 'string' && s.dob.trim()) ? s.dob.trim() : null;
          const { rows: inserted } = await db.query(
            `INSERT INTO students (school_id, name, roll_no, class, section, admission_no, parent_name, parent_phone, previous_dues, dob, aadhaar_no, pen_no)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
            [req.user.schoolId, s.name, rollNo, s.class, s.section,
             s.admissionNo || s.admission_no || null, s.parentName || s.parent_name || null,
             s.parentPhone || s.parent_phone || null, prevDues, dob, aadhaarNo, penNo]
          );
          // Mirror the "Add Previous Due" flow (Fees.jsx submitPrev) so an
          // imported previousDues amount actually shows up in Fee Management
          // instead of only sitting as a silent reference number on the student.
          if (prevDues > 0) {
            await db.query(
              `INSERT INTO fees
                (school_id, student_id, student_name, class, term, fee_type,
                 total_due, total_paid, balance, status, concession, receipts)
               VALUES ($1,$2,$3,$4,'Previous Year',$5,$6,0,$6,'unpaid',0,'[]')`,
              [req.user.schoolId, inserted[0].id, s.name, s.class, 'Previous Year Dues', prevDues]
            );
          }
          // Same idea for the current academic year's fee — lands in the
          // "Current Fees" tab (any term other than 'Previous Year' counts).
          if (currentDue > 0) {
            await db.query(
              `INSERT INTO fees
                (school_id, student_id, student_name, class, term, fee_type,
                 total_due, total_paid, balance, status, concession, receipts)
               VALUES ($1,$2,$3,$4,'Annual','Tuition Fee',$5,0,$5,'unpaid',0,'[]')`,
              [req.user.schoolId, inserted[0].id, s.name, s.class, currentDue]
            );
          }
          results.inserted++;
        }
      } catch (e) { results.errors.push({ row: s.name, error: e.message }); }
    }
    res.json(results);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/students/bulk-promote
router.post('/bulk-promote', authenticate, requireAdmin, async (req, res) => {
  try {
    const { fromClass, toClass } = req.body;
    const schoolId = req.user.schoolId;
    if (!fromClass || !toClass) return res.status(400).json({ error: 'fromClass and toClass required' });

    const { rows: stList } = await db.query(
      'SELECT id, name FROM students WHERE school_id=$1 AND class=$2',
      [schoolId, String(fromClass)]
    );
    let updated = 0;
    for (const st of stList) {
      const { rows: feeRows } = await db.query(
        "SELECT balance FROM fees WHERE school_id=$1 AND student_id=$2 AND status!='paid'",
        [schoolId, st.id]
      );
      const previousDues = feeRows.reduce((s, f) => s + Number(f.balance || 0), 0);
      await db.query('UPDATE students SET class=$1, previous_dues=$2 WHERE id=$3',
        [String(toClass), previousDues, st.id]);
      await db.query("UPDATE fees SET class=$1 WHERE school_id=$2 AND student_id=$3 AND status!='paid'",
        [String(toClass), schoolId, st.id]);
      if (st.name) {
        await db.query(
          "UPDATE fees SET class=$1 WHERE school_id=$2 AND student_name=$3 AND class=$4 AND status!='paid' AND student_id IS NULL",
          [String(toClass), schoolId, st.name, String(fromClass)]
        );
      }
      updated++;
    }
    res.json({ updated });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/students/promote-all
router.post('/promote-all', authenticate, requireAdmin, async (req, res) => {
  try {
    const schoolId = req.user.schoolId;
    const { rows: all } = await db.query('SELECT id, name, class FROM students WHERE school_id=$1', [schoolId]);
    let updated = 0;
    for (const st of all) {
      const num = parseInt(st.class);
      if (isNaN(num)) continue;
      const fromClass = String(num);
      const toClass   = String(num + 1);
      const { rows: feeRows } = await db.query(
        "SELECT balance FROM fees WHERE school_id=$1 AND student_id=$2 AND status!='paid'",
        [schoolId, st.id]
      );
      const previousDues = feeRows.reduce((s, f) => s + Number(f.balance || 0), 0);
      await db.query('UPDATE students SET class=$1, previous_dues=$2 WHERE id=$3', [toClass, previousDues, st.id]);
      await db.query("UPDATE fees SET class=$1 WHERE school_id=$2 AND student_id=$3 AND status!='paid'", [toClass, schoolId, st.id]);
      if (st.name) {
        await db.query(
          "UPDATE fees SET class=$1 WHERE school_id=$2 AND student_name=$3 AND class=$4 AND status!='paid' AND student_id IS NULL",
          [toClass, schoolId, st.name, fromClass]
        );
      }
      updated++;
    }
    res.json({ updated });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/students/demote
router.post('/demote', authenticate, requireAdmin, async (req, res) => {
  try {
    const { fromClass, all: demoteAll } = req.body;
    const schoolId = req.user.schoolId;
    let q = 'SELECT id, class FROM students WHERE school_id=$1';
    const params = [schoolId];
    if (!demoteAll && fromClass) { q += ' AND class=$2'; params.push(String(fromClass)); }
    const { rows: stList } = await db.query(q, params);
    let updated = 0;
    for (const st of stList) {
      const num = parseInt(st.class);
      if (isNaN(num) || num <= 1) continue;
      await db.query('UPDATE students SET class=$1 WHERE id=$2', [String(num - 1), st.id]);
      updated++;
    }
    res.json({ updated });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/students/manual-move
router.post('/manual-move', authenticate, requireAdmin, async (req, res) => {
  try {
    const { studentId, fromClass, newClass, newSection } = req.body;
    const schoolId = req.user.schoolId;
    if (!newClass) return res.status(400).json({ error: 'newClass required' });

    const setCols = { class: String(newClass) };
    if (newSection !== undefined && newSection !== '') setCols.section = newSection;

    const moveFeeClass = async (st, oldClass) => {
      await db.query("UPDATE fees SET class=$1 WHERE school_id=$2 AND student_id=$3 AND status!='paid'",
        [String(newClass), schoolId, st.id]);
      if (st.name && oldClass) {
        await db.query(
          "UPDATE fees SET class=$1 WHERE school_id=$2 AND student_name=$3 AND class=$4 AND status!='paid' AND student_id IS NULL",
          [String(newClass), schoolId, st.name, String(oldClass)]
        );
      }
    };

    let updated = 0;
    if (studentId) {
      const { rows } = await db.query('SELECT id, name, class FROM students WHERE id=$1 AND school_id=$2', [studentId, schoolId]);
      if (rows[0]) {
        const built = buildSet(setCols);
        await db.query(`UPDATE students SET ${built.sets} WHERE id=$${built.next} AND school_id=$${built.next+1}`,
          [...built.vals, studentId, schoolId]);
        await moveFeeClass(rows[0], rows[0].class);
        updated = 1;
      }
    } else if (fromClass) {
      const { rows: stList } = await db.query('SELECT id, name, class FROM students WHERE school_id=$1 AND class=$2', [schoolId, String(fromClass)]);
      for (const st of stList) {
        const built = buildSet(setCols);
        await db.query(`UPDATE students SET ${built.sets} WHERE id=$${built.next}`, [...built.vals, st.id]);
        await moveFeeClass(st, fromClass);
        updated++;
      }
    }
    res.json({ updated });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/students — supports search by name/admissionNo/rollNo (q), mobile,
// aadhaar, PEN, and class (section 12).
router.get('/', authenticate, requireStaff, async (req, res) => {
  try {
    const { schoolId, role, assignedClasses } = req.user;
    const { q, mobile, aadhaar, pen, class: cls } = req.query;
    const clauses = ['school_id=$1'];
    const params = [schoolId];

    if (role === 'teacher') {
      // Fail closed: a teacher with no class assignment must not see the
      // entire school's student directory.
      if (!Array.isArray(assignedClasses) || assignedClasses.length === 0) return res.json([]);
      // Dialect-safe scope (Postgres ANY() breaks on the offline SQLite).
      const { clause, params: sp } = classScope(assignedClasses, params.length + 1);
      clauses.push(clause);
      params.push(...sp);
    }
    if (cls) {
      const scopedClass = classFilter(cls, params.length + 1);
      clauses.push(scopedClass.clause);
      params.push(...scopedClass.params);
    }
    if (q) {
      params.push(`%${q.toLowerCase()}%`);
      clauses.push(`(LOWER(name) LIKE $${params.length} OR LOWER(admission_no) LIKE $${params.length} OR LOWER(roll_no) LIKE $${params.length})`);
    }
    if (mobile) {
      params.push(`%${mobile}%`);
      clauses.push(`(parent_phone LIKE $${params.length} OR parent_whats_app LIKE $${params.length})`);
    }
    if (aadhaar) { params.push(aadhaar); clauses.push(`aadhaar_no=$${params.length}`); }
    if (pen)     { params.push(pen);     clauses.push(`pen_no=$${params.length}`); }

    const query = `SELECT * FROM students WHERE ${clauses.join(' AND ')} ORDER BY class, roll_no`;
    const { rows } = await db.query(query, params);
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/students/:id
router.get('/:id', authenticate, requireCashier, async (req, res) => {
  try {
    const { rows } = await db.query('SELECT * FROM students WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(normalize(rows[0]));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/students
router.post('/', authenticate, requireAdmin, upload.single('photo'), handleUploadError, ...studentRules, async (req, res) => {
  try {
    const b = { ...req.body };
    if (req.file) b.photo = `/uploads/students/${req.file.filename}`;
    const { rows } = await db.query(
      `INSERT INTO students
        (school_id, name, roll_no, class, section, admission_no, photo, dob, gender, category,
         aadhaar_no, address, parent_name, parent_phone, parent_whats_app, previous_school,
         fee_category, concession, previous_dues, admission_date, is_active,
         pen_no, father_aadhaar_no, mother_aadhaar_no, guardian_aadhaar_no)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
       RETURNING *`,
      [req.user.schoolId, b.name, b.rollNo||b.roll_no, b.class, b.section,
       b.admissionNo||b.admission_no, b.photo, b.dob||null, b.gender, b.category,
       b.aadhaarNo||b.aadhaar_no, b.address, b.parentName||b.parent_name,
       b.parentPhone||b.parent_phone, b.parentWhatsApp||b.parent_whats_app,
       b.previousSchool||b.previous_school, b.feeCategory||b.fee_category,
       b.concession||0, b.previousDues||b.previous_dues||0,
       b.admissionDate||b.admission_date||null,
       b.isActive !== undefined ? b.isActive : true,
       b.penNo||b.pen_no, b.fatherAadhaarNo||b.father_aadhaar_no,
       b.motherAadhaarNo||b.mother_aadhaar_no, b.guardianAadhaarNo||b.guardian_aadhaar_no]
    );
    const created = rows[0];
    notify(req.user.schoolId, 'admission', 'New Admission', `${created.name} was admitted to Class ${created.class}`);
    res.status(201).json(normalize(created));
  } catch (err) {
    if (isDuplicatePen(err)) return res.status(409).json({ error: 'This PEN Number is already registered to another student.' });
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/students/:id
router.put('/:id', authenticate, requireAdmin, upload.single('photo'), handleUploadError, async (req, res) => {
  try {
    const b = { ...req.body };
    if (req.file) b.photo = `/uploads/students/${req.file.filename}`;
    const fieldMap = {
      name:'name', class:'class', section:'section', gender:'gender', category:'category',
      address:'address', photo:'photo', dob:'dob', admissionDate:'admission_date',
      rollNo:'roll_no', admissionNo:'admission_no', aadhaarNo:'aadhaar_no',
      parentName:'parent_name', parentPhone:'parent_phone', parentWhatsApp:'parent_whats_app',
      previousSchool:'previous_school', feeCategory:'fee_category',
      concession:'concession', previousDues:'previous_dues', isActive:'is_active',
      penNo:'pen_no', fatherAadhaarNo:'father_aadhaar_no',
      motherAadhaarNo:'mother_aadhaar_no', guardianAadhaarNo:'guardian_aadhaar_no',
    };
    const updateData = {};
    for (const [camel, snake] of Object.entries(fieldMap)) {
      if (b[camel] !== undefined) updateData[snake] = b[camel];
      else if (b[snake] !== undefined) updateData[snake] = b[snake];
    }
    const built = buildSet(updateData);
    if (!built) return res.status(400).json({ error: 'Nothing to update' });
    const { rows } = await db.query(
      `UPDATE students SET ${built.sets} WHERE id=$${built.next} AND school_id=$${built.next+1} RETURNING *`,
      [...built.vals, req.params.id, req.user.schoolId]
    );
    res.json(normalize(rows[0]));
  } catch (err) {
    if (isDuplicatePen(err)) return res.status(409).json({ error: 'This PEN Number is already registered to another student.' });
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/students/:id
router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM students WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Document management (section 10/11) ─────────────────────────────────────
// Uploaded files are never served from the public /uploads static path —
// these are Aadhaar cards, birth certificates, etc., so every read goes
// through GET /:id/documents/:docType/file, which checks the JWT and school
// ownership before streaming the file.

// GET /api/students/:id/documents — checklist of uploaded vs missing docs.
router.get('/:id/documents', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows: sRows } = await db.query('SELECT id FROM students WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    if (!sRows[0]) return res.status(404).json({ error: 'Student not found' });

    const { rows } = await db.query(
      'SELECT doc_type, original_filename, uploaded_at FROM student_documents WHERE student_id=$1 AND school_id=$2',
      [req.params.id, req.user.schoolId]
    );
    const byType = Object.fromEntries(normalizeAll(rows).map(d => [d.docType, d]));
    const checklist = [...VALID_DOC_TYPES].map(docType => ({
      docType,
      mandatory: MANDATORY_DOC_TYPES.has(docType),
      uploaded: !!byType[docType],
      originalFilename: byType[docType]?.originalFilename || null,
      uploadedAt: byType[docType]?.uploadedAt || null,
    }));
    res.json(checklist);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Resolve a student_documents.file_path (a path relative to SECURE_UPLOAD_BASE,
// e.g. "students/169...-abc.pdf") to an absolute path, refusing anything that
// would escape the secure upload root.
const resolveSecurePath = (relativePath) => {
  const abs = path.join(SECURE_UPLOAD_BASE, relativePath);
  if (!abs.startsWith(path.join(SECURE_UPLOAD_BASE, path.sep)) && abs !== SECURE_UPLOAD_BASE) return null;
  return abs;
};

// POST /api/students/:id/documents/:docType — upload or replace one document.
router.post('/:id/documents/:docType', authenticate, requireAdmin, docUpload.single('file'), handleUploadError, async (req, res) => {
  try {
    const { docType } = req.params;
    if (!VALID_DOC_TYPES.has(docType)) return res.status(400).json({ error: 'Invalid document type' });
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const { rows: sRows } = await db.query('SELECT id FROM students WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    if (!sRows[0]) return res.status(404).json({ error: 'Student not found' });

    // Replace semantics: remove any existing file/row for this doc_type first.
    const { rows: existing } = await db.query(
      'SELECT file_path FROM student_documents WHERE student_id=$1 AND doc_type=$2', [req.params.id, docType]
    );
    if (existing[0]) {
      const oldPath = resolveSecurePath(existing[0].file_path);
      if (oldPath) fs.unlink(oldPath, () => {}); // best-effort
      await db.query('DELETE FROM student_documents WHERE student_id=$1 AND doc_type=$2', [req.params.id, docType]);
    }

    // Stored relative to SECURE_UPLOAD_BASE — never under the public /uploads mount.
    const filePath = path.join('students', req.file.filename);
    const { rows } = await db.query(
      `INSERT INTO student_documents (school_id, student_id, doc_type, file_path, original_filename)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [req.user.schoolId, req.params.id, docType, filePath, req.file.originalname]
    );
    res.status(201).json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// GET /api/students/:id/documents/:docType/file — authenticated file stream.
router.get('/:id/documents/:docType/file', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT file_path, original_filename FROM student_documents WHERE student_id=$1 AND school_id=$2 AND doc_type=$3',
      [req.params.id, req.user.schoolId, req.params.docType]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Document not found' });
    const absPath = resolveSecurePath(rows[0].file_path);
    if (!absPath || !fs.existsSync(absPath)) return res.status(404).json({ error: 'File missing from storage' });
    res.sendFile(absPath);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE /api/students/:id/documents/:docType
router.delete('/:id/documents/:docType', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT file_path FROM student_documents WHERE student_id=$1 AND school_id=$2 AND doc_type=$3',
      [req.params.id, req.user.schoolId, req.params.docType]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Document not found' });
    const absPath = resolveSecurePath(rows[0].file_path);
    if (absPath) fs.unlink(absPath, () => {}); // best-effort
    await db.query('DELETE FROM student_documents WHERE student_id=$1 AND school_id=$2 AND doc_type=$3',
      [req.params.id, req.user.schoolId, req.params.docType]);
    res.json({ message: 'Document deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
