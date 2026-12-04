/**
 * Offline server entry — the Admin Electron app's embedded backend.
 *
 * Differences from server.js (the cloud/Postgres entry):
 *   • DB_DRIVER=sqlite  → all routes run against the local SQLite file
 *   • No Stripe/superadmin (cloud-only concerns)
 *   • Adds /api/sync, Socket.io real-time, mDNS advertising, and a background
 *     loop that syncs up to Central (PostgreSQL) WHEN it is reachable.
 *   • Binds 0.0.0.0 so teacher devices on the school LAN can reach it.
 *
 * The school keeps working if Central is down — the sync loop simply retries.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// MUST be set before any module that requires services/db — selects the SQLite driver.
process.env.DB_DRIVER = 'sqlite';
process.env.SQLITE_PATH = process.env.SQLITE_PATH || path.join(__dirname, 'data', 'admin.db');
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  // Offline-safe default so a fresh install boots; override in .env for real deployments.
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'smartgenx-offline-dev-secret-change-me-please-32+';
}

const http = require('http');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');

const { db } = require('./services/dbRouter');
const discovery = require('./services/discovery');
const { startSyncLoop } = require('./services/sync/engine');
const { startScheduler } = require('./services/reminderScheduler');
const { startAutomationScheduler } = require('./services/automationScheduler');

const app = express();
app.set('trust proxy', 'loopback');
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(cors({ origin: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization'], credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
app.use('/uploads', express.static(process.env.SGX_UPLOAD_DIR || path.join(__dirname, 'uploads'), { index: false, dotfiles: 'deny' }));

// ── School-operations routes (the offline core) ────────────────────────────────
// (License activation removed — the app works with no key.)
app.use('/api/auth',          require('./routes/auth'));
app.use('/api/students',      require('./routes/students'));
app.use('/api/teachers',      require('./routes/teachers'));
app.use('/api/fees',          require('./routes/fees'));
app.use('/api/attendance',    require('./routes/attendance'));
app.use('/api/marks',         require('./routes/marks'));
app.use('/api/homework',      require('./routes/homework'));
app.use('/api/reminders',     require('./routes/reminders'));
app.use('/api/reports',       require('./routes/reports'));
app.use('/api/settings',      require('./routes/settings'));
app.use('/api/announcements', require('./routes/announcements'));
app.use('/api/messages',      require('./routes/messages'));
app.use('/api/exams',         require('./routes/exams'));
app.use('/api/expenses',      require('./routes/expenses'));
app.use('/api/holidays',      require('./routes/holidays'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/messaging',     require('./routes/messaging'));
app.use('/api/parents',       require('./routes/parents'));
app.use('/api/parent',        require('./routes/parent'));
app.use('/api/sync',          require('./routes/sync'));
app.use('/api/backup',        require('./routes/backup'));

app.get('/api/health', (_, res) => res.json({ status: 'ok', mode: 'offline', driver: 'sqlite', time: new Date() }));

// ── Serve the React build (Electron loads this) ────────────────────────────────
const buildPath = path.join(__dirname, '..', 'build');
app.use(express.static(buildPath, { index: false }));
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API endpoint not found' });
  res.sendFile(path.join(buildPath, 'index.html'));
});

app.use((err, req, res, _next) => {
  console.error('[Error]', err.message);
  res.status(err.status || 500).json({ error: err.message });
});

const server = http.createServer(app);

// ── Socket.io real-time (accelerator; correctness never depends on it) ─────────
let io = null;
try {
  const { Server } = require('socket.io');
  io = new Server(server, { cors: { origin: true } });
  io.on('connection', (socket) => {
    const schoolId = socket.handshake.query.schoolId;
    if (schoolId) socket.join(`school:${schoolId}`);
  });
  app.set('io', io);
} catch {
  console.warn('[realtime] socket.io not installed — live updates disabled. `npm i socket.io`');
}

// ── Start ──────────────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.SERVER_PORT, 10) || 5000;
const SCHOOL_ID = process.env.SCHOOL_ID || 'school';

function startLocalServer() {
  return new Promise((resolve) => {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`[offline] Admin server on http://0.0.0.0:${PORT} (sqlite: ${process.env.SQLITE_PATH})`);

      // Advertise on the LAN so teacher devices find us with no IP entry.
      discovery.advertise({ port: PORT, schoolId: SCHOOL_ID, version: '1.0.0' });

      // Background sync up to Central (only acts when CENTRAL_URL reachable).
      const getPeer = () => process.env.CENTRAL_URL
        ? { baseUrl: process.env.CENTRAL_URL, token: process.env.CENTRAL_TOKEN, name: 'central' }
        : null;
      startSyncLoop(db, getPeer, Number(process.env.SYNC_INTERVAL_MS) || 30000,
        (r) => { if (r.pushed || r.pulled) console.log('[sync]', r); });

      // Run scheduled fee reminders and school automations on the local server too.
      startScheduler();
      startAutomationScheduler();

      // Automatic local DB backups (nightly + on startup, rolling window).
      require('./services/backup').startAutoBackup();

      resolve({ server, io, port: PORT });
    });
  });
}

// Run standalone (node backend/server.local.js) or be imported by Electron.
if (require.main === module) startLocalServer();
module.exports = { app, server, startLocalServer };
