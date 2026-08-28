// ── Database driver selector ───────────────────────────────────────────────────
// DB_DRIVER=pg     (default) → PostgreSQL — the cloud/central server. Unchanged.
// DB_DRIVER=sqlite          → local SQLite via the pg-compat shim (db-sqlite.js).
//                             Used by the offline Admin Electron app (server.local.js).
// Both expose the identical interface { pool, query, buildSet } so every route
// works regardless of tier.
if ((process.env.DB_DRIVER || 'pg').toLowerCase() === 'sqlite') {
  module.exports = require('./db-sqlite');
} else {
  const { Pool } = require('pg');

  // Pool sizing matters here because DATABASE_URL is a DIRECT connection
  // (db.<ref>.supabase.co:5432), which Supabase caps at a low total connection
  // count shared across every client — an unbounded pool can exhaust that
  // limit under real traffic. For higher-concurrency production deployments,
  // point DATABASE_URL at Supabase's connection pooler instead (Dashboard →
  // Project Settings → Database → Connection Pooling, port 6543) and this
  // same config still applies.
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    max: Number(process.env.DB_POOL_MAX) || 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  pool.on('error', (err) => console.error('[DB] Unexpected pool error:', err.message));

  // Simple query helper — returns { rows }
  const query = (text, params) => pool.query(text, params);

  // Build SET clause for dynamic UPDATE queries
  // e.g. buildSet({ name: 'John', age: 30 }) → { sets: '"name"=$1,"age"=$2', vals: ['John',30], next: 3 }
  const buildSet = (obj, startAt = 1) => {
    const entries = Object.entries(obj).filter(([, v]) => v !== undefined);
    if (!entries.length) return null;
    const sets = entries.map(([k], i) => `"${k}" = $${startAt + i}`).join(', ');
    const vals = entries.map(([, v]) => v);
    return { sets, vals, next: startAt + entries.length };
  };

  module.exports = { pool, query, buildSet };
}
