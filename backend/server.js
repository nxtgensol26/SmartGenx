// ── Environment & startup validation ─────────────────────────────────────────
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const REQUIRED_ENV = ['DATABASE_URL', 'JWT_SECRET'];
const missing = REQUIRED_ENV.filter(k => !process.env[k]);
if (missing.length) {
  console.error('[FATAL] Missing required environment variables:', missing.join(', '));
  // ── Safe startup diagnostic (names only, NEVER values) ──────────────────────
  // Helps distinguish "not set" from a name/whitespace/empty mismatch without
  // ever exposing a secret. Lists env KEY NAMES (not values) that look relevant.
  try {
    const keys = Object.keys(process.env);
    const relevant = keys.filter(k => /DATA|JWT|SECRET|URL|PG|POSTGRES|SUPA|DB_|RENDER|NODE_ENV|PORT/i.test(k)).sort();
    console.error('[DIAG] total env keys:', keys.length);
    console.error('[DIAG] relevant key NAMES present (values hidden):', JSON.stringify(relevant));
    for (const k of REQUIRED_ENV) {
      const raw = process.env[k];
      console.error(`[DIAG] ${k}: present=${k in process.env} type=${typeof raw} length=${raw ? raw.length : 0}`);
    }
  } catch (e) { console.error('[DIAG] diagnostic error:', e.message); }
  process.exit(1);
}
if (process.env.JWT_SECRET.length < 32) {
  console.error('[FATAL] JWT_SECRET must be at least 32 characters long.');
  process.exit(1);
}

const express    = require('express');
const helmet     = require('helmet');
const cors       = require('cors');
const rateLimit  = require('express-rate-limit');
const { pool }   = require('./services/db');
const { startScheduler } = require('./services/reminderScheduler');
const { startAutomationScheduler } = require('./services/automationScheduler');

const app = express();
const isProd = process.env.NODE_ENV === 'production';

// Trust the React dev proxy / loopback (suppresses express-rate-limit warning)
app.set('trust proxy', 'loopback');

// ── Stripe webhook — raw body MUST be registered before express.json() ────────
// Stripe requires the raw Buffer to verify the webhook signature.
// We apply express.raw() only to this one path, before any JSON parsing.
app.use('/api/payments/webhook', express.raw({ type: 'application/json' }));

// ── Security headers (helmet) ─────────────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: false, // React app manages its own CSP
  crossOriginEmbedderPolicy: false,
}));

// ── CORS ──────────────────────────────────────────────────────────────────────
// In production lock this down to your actual domain.
// Set ALLOWED_ORIGIN=https://yourdomain.com in .env
const allowedOrigin = process.env.ALLOWED_ORIGIN || '*';
app.use(cors({
  origin: allowedOrigin === '*' ? true : allowedOrigin,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
}));

// ── Body parsers — strict size limits ─────────────────────────────────────────
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// ── Rate limiters ─────────────────────────────────────────────────────────────
// Login: max 10 attempts per 15 minutes per IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again after 15 minutes.' },
  skipSuccessfulRequests: true,
});

// General API: generous per-minute ceiling — a data-heavy admin SPA legitimately
// fires many reads per page (and React StrictMode doubles them in dev).
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX) || 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
});

// Upload endpoints: throttle actual uploads/writes only. This limiter wraps the
// students/teachers/settings routers, so it must NOT count GET reads — doing so
// caused 429 storms on /students, /teachers and /settings that the dashboard
// fetches repeatedly, making pages appear to "load late".
const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Upload rate limit exceeded.' },
  skip: (req) => req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS',
});

app.use('/api/', apiLimiter);
app.use('/api/auth/login', loginLimiter);

// ── Static uploads — no directory listing, serve files only ──────────────────
// SGX_UPLOAD_DIR is set by the Electron host (packaged app: backend/ is
// read-only, so uploads live in the user's AppData). Dev falls back to backend/uploads.
const uploadsDir = process.env.SGX_UPLOAD_DIR || path.join(__dirname, 'uploads');
app.use('/uploads', express.static(uploadsDir, {
  index: false,
  dotfiles: 'deny',
}));

// ── API Routes ────────────────────────────────────────────────────────────────
app.use('/api/payments',      require('./routes/payments'));
app.use('/api/auth',          require('./routes/auth'));
app.use('/api/students',      uploadLimiter, require('./routes/students'));
app.use('/api/teachers',      uploadLimiter, require('./routes/teachers'));
app.use('/api/fees',          require('./routes/fees'));
app.use('/api/attendance',    require('./routes/attendance'));
app.use('/api/marks',         require('./routes/marks'));
app.use('/api/homework',      uploadLimiter, require('./routes/homework'));
app.use('/api/reminders',     require('./routes/reminders'));
app.use('/api/reports',       require('./routes/reports'));
app.use('/api/settings',      uploadLimiter, require('./routes/settings'));
app.use('/api/superadmin',    require('./routes/superadmin'));
app.use('/api/announcements', require('./routes/announcements'));
app.use('/api/messages',      require('./routes/messages'));
app.use('/api/exams',         require('./routes/exams'));
app.use('/api/expenses',      require('./routes/expenses'));
app.use('/api/holidays',      require('./routes/holidays'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/messaging',     require('./routes/messaging'));
app.use('/api/parents',       require('./routes/parents'));
app.use('/api/parent',        require('./routes/parent'));

const healthPayload = () => ({
  status: 'ok',
  time: new Date(),
  driver: (process.env.DB_DRIVER || 'pg'),
  testMode: process.env.TEST_MODE === 'true' || (!process.env.STRIPE_SECRET_KEY && process.env.NODE_ENV !== 'production'),
  stripeConfigured: !!process.env.STRIPE_SECRET_KEY,
});
// Both paths return the same payload. Cloud platforms (Railway/Render/etc.)
// probe a bare `/health`; the SPA/desktop clients call `/api/health`.
app.get('/api/health', (_, res) => res.json(healthPayload()));
app.get('/health',     (_, res) => res.json(healthPayload()));

// ── Serve React build (optional) ──────────────────────────────────────────────
// On a pure API deployment (Teacher APK + Admin EXE are the clients) the React
// build may be absent — that's fine. Only wire up static hosting when it exists,
// and never let a missing build turn a non-API request into a 500.
const buildPath = path.join(__dirname, '..', 'build');
const fs = require('fs');
const hasBuild = fs.existsSync(path.join(buildPath, 'index.html'));
if (hasBuild) {
  app.use(express.static(buildPath, { index: false }));
}

app.get('*', (req, res) => {
  // API paths never fall through to the SPA.
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  if (hasBuild) return res.sendFile(path.join(buildPath, 'index.html'));
  // API-only deployment: no web UI bundled here.
  res.json({ service: 'SmartGenX API', status: 'ok', docs: '/health' });
});

// ── Global error handler — never leak stack traces in production ───────────────
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[Error]', err.message, isProd ? '' : err.stack);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    error: isProd ? 'An internal error occurred' : err.message,
  });
});

// ── Start server ──────────────────────────────────────────────────────────────
// Cloud hosts (Railway/Render/Heroku) inject PORT — honour it first. Locally we
// use SERVER_PORT to avoid colliding with react-scripts/preview tools (which use
// PORT for the frontend dev server). Falls back to 5000.
const PORT = parseInt(process.env.PORT, 10) || parseInt(process.env.SERVER_PORT, 10) || 5000;

// Detect TEST MODE (used in registration & login flows)
const TEST_MODE = process.env.TEST_MODE === 'true'
  || (!process.env.STRIPE_SECRET_KEY && process.env.NODE_ENV !== 'production');

// ── Start accepting traffic IMMEDIATELY ───────────────────────────────────────
// The process binds the port and serves /health right away, independent of the
// database. This is a liveness signal (is the process up?) for health checks
// (Render / UptimeRobot) — deliberately NOT gated on DB connectivity so a
// transient DB outage never flips the monitor to DOWN or restarts the service.
app.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('  ╔════════════════════════════════════════════════════════════╗');
  console.log(`  ║  SmartGenX server running on port ${String(PORT).padEnd(24)} ║`);
  console.log('  ╠════════════════════════════════════════════════════════════╣');
  if (TEST_MODE) {
    console.log('  ║  ⚠  TEST MODE — schools auto-activate on register          ║');
    console.log('  ║      Stripe payment is bypassed. DO NOT use in production.║');
  } else {
    console.log('  ║  ✓  PRODUCTION MODE — Stripe payment required to activate ║');
  }
  console.log(`  ║  Environment: ${(process.env.NODE_ENV||'development').padEnd(45)} ║`);
  console.log('  ╚════════════════════════════════════════════════════════════╝');
  console.log('');
  startScheduler();
  startAutomationScheduler();

  // LAN discovery: when running on the Admin's PC (embedded in the desktop
  // app, or in dev), advertise _smartgenx._tcp so the Teacher mobile app
  // finds this server on the school WiFi without typing an IP.
  // Never enabled on a hosted/production server.
  if (process.env.SGX_LAN_DISCOVERY === '1' || process.env.NODE_ENV !== 'production') {
    try {
      require('./services/discovery').advertise({ port: PORT, schoolId: 'smartgenx' });
    } catch (e) {
      console.warn('[discovery] LAN advertising unavailable:', e.message);
    }
  }
});

// ── Connect to PostgreSQL in the background (readiness) ────────────────────────
// Retries indefinitely with capped backoff. A DB outage logs but never exits the
// process, so /health stays 200 while the pool recovers. (REQUIRED_ENV validation
// above still hard-fails at startup if DATABASE_URL/JWT_SECRET are missing.)
const connectDb = async (attempt = 1) => {
  try {
    await pool.query('SELECT 1');
    console.log('[DB] PostgreSQL connected successfully');
  } catch (err) {
    const delay = Math.min(2000 * attempt, 15000);
    console.warn(`[DB] connection attempt ${attempt} failed: ${err.message}. Retrying in ${delay}ms…`);
    setTimeout(() => connectDb(attempt + 1), delay);
  }
};
connectDb();

module.exports = app;
