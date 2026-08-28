const router = require('express').Router();
const { authenticate, requireAdmin } = require('../middleware/auth');
const { runBackup, backupDir } = require('../services/backup');

// Admin taps "Backup now" → take an immediate DB snapshot.
router.post('/now', authenticate, requireAdmin, async (_req, res) => {
  const r = await runBackup('manual');
  if (!r.ok) return res.status(500).json({ error: r.error });
  res.json({ ok: true, file: r.file });
});

// Where the backups live (so the UI can show it / open the folder).
router.get('/location', authenticate, requireAdmin, (_req, res) => res.json({ dir: backupDir() }));

module.exports = router;
