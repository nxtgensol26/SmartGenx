/**
 * SQLite driver with a Postgres-compatibility shim.
 *
 * Goal: be a drop-in for services/db-pg.js so the existing Express routes —
 * which were written for `pg` — run unchanged against a local SQLite file.
 * This is what makes the Admin Electron app work fully offline.
 *
 * It exports the same surface as the pg module: { pool, query, buildSet }.
 *
 * Translations performed at call time:
 *   1. `$1,$2,…` placeholders → `?` (occurrence order; repeats/gaps handled)
 *   2. INSERTs into uuid-PK tables get a `crypto.randomUUID()` id injected
 *      (Postgres uses gen_random_uuid() defaults; SQLite/PG ids must be valid
 *      UUIDs so they survive sync into Postgres UUID columns)
 *   3. RETURNING / SELECT → .all(); other writes → .run()
 *   4. bind coercion: boolean→0/1, Date→ISO, object/array→JSON string, undefined→null
 *   5. read coercion: JSON columns parsed, boolean columns → true/false (registry)
 *
 * Known gaps (see docs §10): INSERT…SELECT id injection, ON CONFLICT…RETURNING,
 * and any Postgres array operators must be verified route-by-route.
 */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
let Database;
try {
  Database = require('better-sqlite3');
} catch (e) {
  throw new Error(
    "[db-sqlite] better-sqlite3 is not installed. Run `npm i better-sqlite3` " +
    "(the offline/Electron build needs it). Original error: " + e.message
  );
}
const { JSON_COLUMNS, BOOL_COLUMNS } = require('./sync/columns');

// ── which tables have a UUID primary key we must populate on INSERT ────────────
const UUID_ID_TABLES = new Set([
  'schools', 'admins', 'teachers', 'students', 'fees', 'attendances', 'marks',
  'homeworks', 'reminders', 'announcements', 'messages', 'exams',
  'exam_timetable', 'expenses', 'holidays', 'report_templates', 'devices',
  'audit_log', 'login_activity', 'student_documents', 'notifications', 'parents',
]);

// Global name sets for read coercion (column names are unambiguous in this schema).
const JSON_NAMES = new Set(Object.values(JSON_COLUMNS).flat());
const BOOL_NAMES = new Set(Object.values(BOOL_COLUMNS).flat());

// ── open the database ─────────────────────────────────────────────────────────
const DB_PATH = process.env.SQLITE_PATH || path.join(__dirname, '..', 'data', 'admin.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const sqlite = new Database(DB_PATH);
sqlite.pragma('journal_mode = WAL');     // concurrent readers, durable writes
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('busy_timeout = 5000');

// Register Postgres-ish helpers for any stray usage in route SQL.
sqlite.function('gen_random_uuid', () => crypto.randomUUID());
sqlite.function('now', () => new Date().toISOString());

// Apply schema (idempotent — all CREATE TABLE IF NOT EXISTS).
const schemaPath = path.join(__dirname, '..', 'db', 'schema.sqlite.sql');
if (fs.existsSync(schemaPath)) {
  sqlite.exec(fs.readFileSync(schemaPath, 'utf8'));
} else {
  console.warn('[db-sqlite] schema.sqlite.sql not found — tables must be created elsewhere.');
}

// Add-columns migration for tables that already existed before a schema
// change — CREATE TABLE IF NOT EXISTS above is a no-op on existing tables,
// so new columns (e.g. the section-21 login-lockout fields) never appear on
// an already-created admin.db without this. Checks PRAGMA table_info first
// so it's safe to run on every boot regardless of SQLite version.
function ensureColumns(table, columns) {
  const existing = new Set(sqlite.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name));
  for (const [name, ddl] of Object.entries(columns)) {
    if (!existing.has(name)) sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}
const LOGIN_LOCKOUT_COLUMNS = {
  failed_login_attempts: 'failed_login_attempts INTEGER NOT NULL DEFAULT 0',
  account_locked:        'account_locked INTEGER NOT NULL DEFAULT 0',
  locked_until:           'locked_until TEXT',
  last_failed_login:      'last_failed_login TEXT',
  last_login_ip:          'last_login_ip TEXT',
};
for (const t of ['super_admins', 'admins', 'teachers']) ensureColumns(t, LOGIN_LOCKOUT_COLUMNS);

ensureColumns('schools', {
  website:                'website TEXT',
  automation_webhook_url: 'automation_webhook_url TEXT',
});

// Admin/cashier activation flag (user management: activate / deactivate).
ensureColumns('admins', {
  is_active: 'is_active INTEGER NOT NULL DEFAULT 1',
});

ensureColumns('teachers', {
  cv_path:              'cv_path TEXT',
  cv_original_filename: 'cv_original_filename TEXT',
});

// SQLite's ALTER TABLE ADD COLUMN cannot carry a UNIQUE constraint, so pen_no
// is added as a plain column here and uniqueness is enforced by a separate
// unique index (NULLs don't collide, so students without a PEN yet are fine).
ensureColumns('students', {
  pen_no:              'pen_no TEXT',
  father_aadhaar_no:   'father_aadhaar_no TEXT',
  mother_aadhaar_no:   'mother_aadhaar_no TEXT',
  guardian_aadhaar_no: 'guardian_aadhaar_no TEXT',
});
sqlite.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_students_pen_no ON students(pen_no)');

// Stage 4: generate rev-bump + outbox triggers for EVERY syncable table.
// (Schema ships two as documentation; this guarantees the rest, idempotently.)
const { SYNC_TABLES } = require('./sync/columns');
const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
for (const t of SYNC_TABLES) {
  sqlite.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_${t}_ai AFTER INSERT ON ${t}
    BEGIN INSERT INTO outbox(tbl,op,pk,rev) VALUES ('${t}','upsert',NEW.id,NEW.rev); END;
    CREATE TRIGGER IF NOT EXISTS trg_${t}_au AFTER UPDATE ON ${t}
    WHEN NEW.rev = OLD.rev BEGIN
      UPDATE ${t} SET rev=OLD.rev+1, updated_at=${NOW} WHERE id=NEW.id;
      INSERT INTO outbox(tbl,op,pk,rev)
        VALUES ('${t}', CASE WHEN NEW.deleted=1 THEN 'delete' ELSE 'upsert' END, NEW.id, OLD.rev+1);
    END;
  `);
}

// ── helpers ───────────────────────────────────────────────────────────────────

// $1,$2 → ?  (textual occurrence order; handles repeated/out-of-order params)
function translatePlaceholders(text, params = []) {
  const ordered = [];
  const sql = text.replace(/\$(\d+)/g, (_, n) => {
    ordered.push(params[Number(n) - 1]);
    return '?';
  });
  return { sql, params: ordered };
}

// Coerce a JS value to something better-sqlite3 can bind.
function bindParam(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') return JSON.stringify(v); // JSONB values passed as objects/arrays
  return v;
}

// Inject a UUID id into a standard single-row INSERT that omits it.
// Returns { sql, idValue } or null if not applicable.
function injectInsertId(sql) {
  const head = /^(\s*insert\s+into\s+["'`]?(\w+)["'`]?\s*\()([\s\S]*?)(\)\s*values\s*\()/i;
  const m = head.exec(sql);
  if (!m) return null;
  const table = m[2];
  const colList = m[3];
  if (!UUID_ID_TABLES.has(table)) return null;
  if (/(^|[\s,(])id([\s,)]|$)/i.test(colList.trim())) return null; // id already provided
  const idValue = crypto.randomUUID();
  // replace() keeps everything AFTER the matched head (the VALUES list + RETURNING).
  const newSql = sql.replace(head, (_full, p1, _p2, p3, p4) => p1 + 'id, ' + p3 + p4 + '?, ');
  return { sql: newSql, idValue };
}

// Decide reader vs writer.
const isReader = (sql) => /returning/i.test(sql) || /^\s*(select|pragma|with|explain)/i.test(sql);

// Coerce a returned row back to Postgres shapes.
function coerceRow(row) {
  if (!row) return row;
  for (const k of Object.keys(row)) {
    const v = row[k];
    if (v != null && JSON_NAMES.has(k) && typeof v === 'string') {
      try { row[k] = JSON.parse(v); } catch { /* leave as-is */ }
    } else if (BOOL_NAMES.has(k) && (v === 0 || v === 1)) {
      row[k] = v === 1;
    }
  }
  return row;
}

// ── the pg-compatible query() ─────────────────────────────────────────────────
async function query(text, params = []) {
  // 1. placeholders
  let { sql, params: ordered } = translatePlaceholders(text, params);

  // 2. id injection for bare INSERTs
  let injectedId = null;
  if (/^\s*insert\s+into/i.test(sql)) {
    const inj = injectInsertId(sql);
    if (inj) { sql = inj.sql; injectedId = inj.idValue; }
  }

  // 3. bind coercion (+ prepend injected id)
  const bound = ordered.map(bindParam);
  if (injectedId) bound.unshift(injectedId);

  // 4. execute
  const stmt = sqlite.prepare(sql);
  if (isReader(sql)) {
    const rows = stmt.all(...bound).map(coerceRow);
    return { rows, rowCount: rows.length };
  }
  const info = stmt.run(...bound);
  return { rows: [], rowCount: info.changes, lastInsertRowid: info.lastInsertRowid };
}

// Identical to the pg helper — builds a dynamic SET clause with $-placeholders.
const buildSet = (obj, startAt = 1) => {
  const entries = Object.entries(obj).filter(([, v]) => v !== undefined);
  if (!entries.length) return null;
  const sets = entries.map(([k], i) => `"${k}" = $${startAt + i}`).join(', ');
  const vals = entries.map(([, v]) => v);
  return { sets, vals, next: startAt + entries.length };
};

// `pool` shim so code that does `pool.query('SELECT 1')` / `pool.on('error', …)`
// keeps working (server bootstraps, health checks).
const pool = {
  query,
  on: () => {},
  _sqlite: sqlite, // escape hatch for migrations/sync engine
};

module.exports = { pool, query, buildSet, _sqlite: sqlite };
