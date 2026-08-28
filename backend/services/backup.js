/**
 * Automatic local backups of the SQLite database (offline app only).
 *
 * Uses better-sqlite3's online .backup() API — WAL-safe, so it never produces a
 * corrupt copy the way a raw file copy can. Keeps a rolling window of snapshots.
 *
 *   • nightly  — cron (default 1 AM)
 *   • startup  — one shortly after the app launches (so a crash-prone PC always
 *                has a recent copy)
 *   • manual   — POST /api/backup/now
 *
 * Backups land in SGX_BACKUP_DIR (the Electron host points this at
 * Documents\SmartGenX Backups — easy for the school to find and copy to a USB).
 */
const fs = require('fs');
const path = require('path');

const KEEP = Number(process.env.SGX_BACKUP_KEEP || 14); // rolling window

function backupDir() {
  if (process.env.SGX_BACKUP_DIR) return process.env.SGX_BACKUP_DIR;
  const base = process.env.SQLITE_PATH
    ? path.dirname(process.env.SQLITE_PATH)
    : path.join(__dirname, '..', 'data');
  return path.join(base, 'backups');
}

// Raw better-sqlite3 instance (only present in the SQLite/offline build).
const rawSqlite = () => {
  try { return require('./db')._sqlite || null; } catch { return null; }
};

async function runBackup(reason = 'auto') {
  const sqlite = rawSqlite();
  if (!sqlite) return { ok: false, error: 'Backups are only available in the offline (SQLite) build.' };
  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'); // 2026-06-26-14-30-00
  const file = path.join(dir, `smartgenx-${stamp}.db`);
  try {
    await sqlite.backup(file);   // WAL-safe online snapshot
    prune(dir);
    console.log(`[backup] ${reason} → ${file}`);
    return { ok: true, file };
  } catch (e) {
    console.error('[backup] failed:', e.message);
    return { ok: false, error: e.message };
  }
}

// Keep only the newest KEEP snapshots.
function prune(dir) {
  try {
    fs.readdirSync(dir)
      .filter((f) => /^smartgenx-.*\.db$/.test(f))
      .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
      .slice(KEEP)
      .forEach(({ f }) => { try { fs.unlinkSync(path.join(dir, f)); } catch { /* ignore */ } });
  } catch { /* ignore */ }
}

function startAutoBackup() {
  if (!rawSqlite()) return; // cloud/pg build manages its own backups
  let cron;
  try { cron = require('node-cron'); } catch { console.warn('[backup] node-cron missing'); return; }
  const expr = process.env.SGX_BACKUP_CRON || '0 1 * * *'; // 1 AM daily
  cron.schedule(expr, () => runBackup('nightly'));
  setTimeout(() => runBackup('startup'), 20000); // shortly after launch
  console.log(`[backup] auto-backup ON (${expr}) → ${backupDir()}`);
}

module.exports = { runBackup, startAutoBackup, backupDir };
