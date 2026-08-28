const router = require('express').Router();
const { db, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireAdmin } = require('../middleware/auth');

router.get('/', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT * FROM messages WHERE school_id=$1 ORDER BY created_at DESC LIMIT 100',
      [req.user.schoolId || req.user.school_id]
    );
    res.json(normalizeAll(rows));
  } catch (err) { res.json([]); }
});

router.post('/send', authenticate, requireAdmin, async (req, res) => {
  try {
    const schoolId = req.user.schoolId || req.user.school_id;
    const { recipients, message, channel } = req.body;
    if (!message || !recipients?.length) return res.status(400).json({ error: 'Message and recipients required' });
    await db.query(
      'INSERT INTO messages (school_id, message, channel, recipient_count, recipients) VALUES ($1,$2,$3,$4,$5)',
      [schoolId, message, channel||'sms', recipients.length, JSON.stringify(recipients)]
    );
    res.json({ sent: recipients.length, message: 'Message recorded' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
