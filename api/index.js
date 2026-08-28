/**
 * Vercel serverless entry point.
 *
 * Exports the same Express app the desktop/local server uses. server.js detects
 * process.env.VERCEL (Vercel sets it automatically) and skips app.listen() and
 * the in-process schedulers — on Vercel, requests invoke this function and
 * time-based automations are driven by Vercel Cron → /api/cron/run.
 *
 * All env vars (DATABASE_URL, JWT_SECRET, Twilio/Meta, etc.) come from the
 * Vercel project's Environment Variables, not a .env file.
 */
module.exports = require('../backend/server.js');
