const router = require('express').Router();
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { uploadPhoto, uploadSecureDocument, handleUploadError, SECURE_UPLOAD_BASE } = require('../middleware/upload');
const { teacherRules, teacherUpdateRules } = require('../middleware/validate');

const upload = uploadPhoto('teachers');
const cvUpload = uploadSecureDocument('teachers-cv');

// Same containment check used for student documents — resolves a stored
// relative path against SECURE_UPLOAD_BASE, refusing anything that escapes it.
const resolveSecurePath = (relativePath) => {
  const abs = path.join(SECURE_UPLOAD_BASE, relativePath);
  if (!abs.startsWith(path.join(SECURE_UPLOAD_BASE, path.sep)) && abs !== SECURE_UPLOAD_BASE) return null;
  return abs;
};

const SAFE_COLS = 'id, name, username, photo, school_id, assigned_classes, assigned_subjects, permissions, is_active, last_login, activity_log, created_at, cv_path, cv_original_filename';

router.get('/', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(`SELECT ${SAFE_COLS} FROM teachers WHERE school_id=$1 ORDER BY name`, [req.user.schoolId]);
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(`SELECT ${SAFE_COLS} FROM teachers WHERE id=$1 AND school_id=$2`, [req.params.id, req.user.schoolId]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(normalize(rows[0]));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireAdmin, upload.single('photo'), handleUploadError, ...teacherRules, async (req, res) => {
  try {
    const b = req.body;
    const assignedClasses  = b.assignedClasses  ? JSON.parse(b.assignedClasses)  : [];
    const assignedSubjects = b.assignedSubjects ? JSON.parse(b.assignedSubjects) : [];
    const permissions = b.permissions ? JSON.parse(b.permissions) : { attendance: true, marks: true, homework: true };
    const passwordHash = await bcrypt.hash(b.password, 10);
    const photo = req.file ? `/uploads/teachers/${req.file.filename}` : null;
    const { rows } = await db.query(
      `INSERT INTO teachers (name, username, password_hash, school_id, assigned_classes, assigned_subjects, permissions, photo)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${SAFE_COLS}`,
      [b.name, b.username, passwordHash, req.user.schoolId,
       JSON.stringify(assignedClasses), JSON.stringify(assignedSubjects), JSON.stringify(permissions), photo]
    );
    res.status(201).json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.put('/:id', authenticate, requireAdmin, upload.single('photo'), handleUploadError, ...teacherUpdateRules, async (req, res) => {
  try {
    const b = req.body;
    const sets = []; const vals = []; let i = 1;
    if (b.name !== undefined)      { sets.push(`name=$${i++}`);               vals.push(b.name); }
    if (b.username !== undefined)  { sets.push(`username=$${i++}`);           vals.push(b.username); }
    if (b.isActive !== undefined)  { sets.push(`is_active=$${i++}`);          vals.push(b.isActive); }
    if (req.file)                  { sets.push(`photo=$${i++}`);              vals.push(`/uploads/teachers/${req.file.filename}`); }
    if (b.assignedClasses !== undefined) {
      const val = typeof b.assignedClasses === 'string' ? b.assignedClasses : JSON.stringify(b.assignedClasses);
      sets.push(`assigned_classes=$${i++}`); vals.push(val);
    }
    if (b.assignedSubjects !== undefined) {
      const val = typeof b.assignedSubjects === 'string' ? b.assignedSubjects : JSON.stringify(b.assignedSubjects);
      sets.push(`assigned_subjects=$${i++}`); vals.push(val);
    }
    if (b.permissions !== undefined) {
      const val = typeof b.permissions === 'string' ? b.permissions : JSON.stringify(b.permissions);
      sets.push(`permissions=$${i++}`); vals.push(val);
    }
    if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
    vals.push(req.params.id, req.user.schoolId);
    const { rows } = await db.query(
      `UPDATE teachers SET ${sets.join(',')} WHERE id=$${i} AND school_id=$${i+1} RETURNING ${SAFE_COLS}`, vals
    );
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.patch('/:id/permissions', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(
      `UPDATE teachers SET permissions=$1 WHERE id=$2 AND school_id=$3 RETURNING id, name, username, permissions, is_active`,
      [JSON.stringify(req.body.permissions), req.params.id, req.user.schoolId]
    );
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.patch('/:id/status', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(
      `UPDATE teachers SET is_active=$1 WHERE id=$2 AND school_id=$3 RETURNING id, name, username, is_active`,
      [req.body.isActive, req.params.id, req.user.schoolId]
    );
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.post('/:id/reset-password', authenticate, requireAdmin, async (req, res) => {
  try {
    const hash = await bcrypt.hash(req.body.newPassword, 10);
    await db.query('UPDATE teachers SET password_hash=$1 WHERE id=$2 AND school_id=$3', [hash, req.params.id, req.user.schoolId]);
    res.json({ message: 'Password reset successfully' });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.post('/bulk-lock', authenticate, requireAdmin, async (req, res) => {
  try {
    const { lock } = req.body;
    const perms = JSON.stringify({ attendance: !lock, marks: !lock, homework: !lock });
    await db.query('UPDATE teachers SET permissions=$1 WHERE school_id=$2', [perms, req.user.schoolId]);
    res.json({ message: lock ? 'All teachers locked (exam mode)' : 'All teachers unlocked' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/teachers/:id/cv — upload or replace the teacher's CV/resume.
router.post('/:id/cv', authenticate, requireAdmin, cvUpload.single('file'), handleUploadError, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const { rows: existing } = await db.query('SELECT cv_path FROM teachers WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    if (!existing[0]) return res.status(404).json({ error: 'Teacher not found' });
    if (existing[0].cv_path) {
      const oldPath = resolveSecurePath(existing[0].cv_path);
      if (oldPath) fs.unlink(oldPath, () => {});
    }
    const cvPath = path.join('teachers-cv', req.file.filename);
    const { rows } = await db.query(
      `UPDATE teachers SET cv_path=$1, cv_original_filename=$2 WHERE id=$3 AND school_id=$4 RETURNING ${SAFE_COLS}`,
      [cvPath, req.file.originalname, req.params.id, req.user.schoolId]
    );
    res.status(201).json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// GET /api/teachers/:id/cv/file — authenticated download.
router.get('/:id/cv/file', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query('SELECT cv_path FROM teachers WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    if (!rows[0]?.cv_path) return res.status(404).json({ error: 'No CV on file' });
    const absPath = resolveSecurePath(rows[0].cv_path);
    if (!absPath || !fs.existsSync(absPath)) return res.status(404).json({ error: 'File missing from storage' });
    res.sendFile(absPath);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE /api/teachers/:id/cv
router.delete('/:id/cv', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query('SELECT cv_path FROM teachers WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    if (!rows[0]?.cv_path) return res.status(404).json({ error: 'No CV on file' });
    const absPath = resolveSecurePath(rows[0].cv_path);
    if (absPath) fs.unlink(absPath, () => {});
    await db.query('UPDATE teachers SET cv_path=$1, cv_original_filename=$2 WHERE id=$3 AND school_id=$4', [null, null, req.params.id, req.user.schoolId]);
    res.json({ message: 'CV deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM teachers WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
