const router = require('express').Router();
const { db, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireTeacher, requireStaff } = require('../middleware/auth');

// GET /api/notifications — most recent first, for the bell dropdown.
router.get('/', authenticate, requireStaff, async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT * FROM notifications WHERE school_id=$1 ORDER BY created_at DESC LIMIT $2',
      [req.user.schoolId, 50]
    );
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PUT /api/notifications/:id/read
router.put('/:id/read', authenticate, requireStaff, async (req, res) => {
  try {
    await db.query('UPDATE notifications SET is_read=$1 WHERE id=$2 AND school_id=$3', [true, req.params.id, req.user.schoolId]);
    res.json({ message: 'Marked read' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PUT /api/notifications/read-all
router.put('/read-all', authenticate, requireStaff, async (req, res) => {
  try {
    await db.query('UPDATE notifications SET is_read=$1 WHERE school_id=$2 AND is_read=$3', [true, req.user.schoolId, false]);
    res.json({ message: 'All marked read' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
