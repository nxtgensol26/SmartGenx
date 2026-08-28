const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireAdmin } = require('../middleware/auth');

const isDuplicateUsername = (err) =>
  err.code === '23505' || err.code === 'SQLITE_CONSTRAINT_UNIQUE' || /UNIQUE constraint failed/i.test(err.message || '');

// GET /api/parents — list parent accounts for this school (admin-only).
router.get('/', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT p.id, p.student_id, p.name, p.username, p.is_active, p.created_at, s.name AS student_name
       FROM parents p JOIN students s ON s.id = p.student_id
       WHERE p.school_id=$1 ORDER BY p.created_at DESC`,
      [req.user.schoolId]
    );
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/parents — create a parent login linked to a student.
router.post('/', authenticate, requireAdmin, async (req, res) => {
  try {
    const { studentId, name, username, password } = req.body;
    if (!studentId || !name || !username || !password) {
      return res.status(400).json({ error: 'studentId, name, username and password are required' });
    }
    const { rows: studentRows } = await db.query(
      'SELECT id FROM students WHERE id=$1 AND school_id=$2', [studentId, req.user.schoolId]
    );
    if (!studentRows[0]) return res.status(404).json({ error: 'Student not found' });

    const passwordHash = await bcrypt.hash(password, 10);
    const { rows } = await db.query(
      `INSERT INTO parents (school_id, student_id, name, username, password_hash)
       VALUES ($1,$2,$3,$4,$5) RETURNING id, student_id, name, username, is_active, created_at`,
      [req.user.schoolId, studentId, name, username, passwordHash]
    );
    res.status(201).json(normalize(rows[0]));
  } catch (err) {
    if (isDuplicateUsername(err)) return res.status(409).json({ error: 'This username is already taken.' });
    res.status(400).json({ error: err.message });
  }
});

// POST /api/parents/:id/reset-password
router.post('/:id/reset-password', authenticate, requireAdmin, async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword) return res.status(400).json({ error: 'newPassword is required' });
    const hash = await bcrypt.hash(newPassword, 10);
    await db.query('UPDATE parents SET password_hash=$1 WHERE id=$2 AND school_id=$3', [hash, req.params.id, req.user.schoolId]);
    res.json({ message: 'Password reset successfully' });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// PATCH /api/parents/:id/status — activate/deactivate a parent login.
router.patch('/:id/status', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(
      'UPDATE parents SET is_active=$1 WHERE id=$2 AND school_id=$3 RETURNING id, name, username, is_active',
      [req.body.isActive, req.params.id, req.user.schoolId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// DELETE /api/parents/:id
router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM parents WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
