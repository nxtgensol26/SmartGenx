/**
 * Cron endpoint — only used on serverless hosts (Vercel) where there is no
 * long-running process to run node-cron. Vercel Cron (configured in
 * vercel.json) calls GET /api/cron/run on a schedule; this fires any school
 * automations whose time has passed today. Protected by CRON_SECRET so the
 * public URL can't be triggered by anyone.
 *
 * On the admin PC / Railway / Render this endpoint is harmless and unused —
 * the in-process scheduler handles automations there.
 */
const router = require('express').Router();
const { runDueAutomations } = require('../services/automationScheduler');

router.get('/run', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  // Vercel Cron sends "Authorization: Bearer <CRON_SECRET>" when the secret is set.
  const auth = req.headers.authorization || '';
  const provided = auth.replace(/^Bearer\s+/i, '') || req.query.key;
  if (!secret || provided !== secret) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    await runDueAutomations();
    res.json({ ok: true, ranAt: new Date().toISOString() });
  } catch (err) {
    console.error('[Cron] run failed:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
