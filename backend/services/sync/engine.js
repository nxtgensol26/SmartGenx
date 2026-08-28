/**
 * Sync engine — docs §5.
 *
 * Symmetric: the same apply/collect logic serves Teacher↔Admin (LAN) and
 * Admin↔Central (internet). Server-side handlers (routes/sync.js) call
 * applyEnvelope/collectChanges; the client runner (runSyncOnce) is what the
 * Admin app uses to push its outbox up to Central and pull Central's changes.
 *
 * Conflict policy: Last-Writer-Wins by (rev, updated_at, origin); the loser is
 * preserved in audit_log. Money tables are append-only by design, so payments
 * never overwrite — they accumulate.
 *
 * Works on both Postgres (central) and SQLite (admin) because every statement
 * uses `$n` placeholders and ON CONFLICT, which both dialects support.
 */
const axios = require('axios');
const { SYNC_TABLES } = require('./columns');

// Stringify nested objects/arrays so the value binds on BOTH pg (jsonb wants a
// string) and sqlite (stores text). Leave scalars/dates/booleans untouched.
function coerceWrite(v) {
  if (v !== null && typeof v === 'object' && !(v instanceof Date)) return JSON.stringify(v);
  return v;
}

// ── SERVER SIDE ────────────────────────────────────────────────────────────────

// Apply one inbound envelope with LWW. Returns { status:'applied'|'conflict'|'skipped' }.
async function applyEnvelope(db, env) {
  const { tbl, pk, rev, op, payload } = env;
  if (!SYNC_TABLES.includes(tbl)) return { status: 'skipped', reason: 'table not syncable' };

  const { rows: existingRows } = await db.query(`SELECT * FROM "${tbl}" WHERE id=$1`, [pk]);
  const existing = existingRows[0];

  // LWW comparison
  if (existing) {
    const localRev = Number(existing.rev || 0);
    const incRev = Number(rev || 0);
    const newer =
      incRev > localRev ||
      (incRev === localRev && String(env.ts || '') > String(existing.updated_at || '')) ||
      (incRev === localRev && String(env.origin || '') > String(existing.origin || ''));
    if (!newer) {
      await audit(db, tbl, pk, 'sync-conflict', env.origin, existing, payload);
      return { status: 'conflict', keptRev: localRev };
    }
  }

  if (op === 'delete') {
    await db.query(`UPDATE "${tbl}" SET deleted=1, rev=$1, updated_at=$2, origin=$3 WHERE id=$4`,
      [rev, env.ts, env.origin, pk]);
    await audit(db, tbl, pk, 'sync-win', env.origin, existing, { deleted: true });
    return { status: 'applied' };
  }

  // upsert
  const row = { ...payload, id: pk, rev, updated_at: env.ts, origin: env.origin };
  const cols = Object.keys(row);
  const vals = cols.map((c) => coerceWrite(row[c]));
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(',');
  const updates = cols.filter((c) => c !== 'id').map((c) => `"${c}"=EXCLUDED."${c}"`).join(',');
  await db.query(
    `INSERT INTO "${tbl}" (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${placeholders})
     ON CONFLICT (id) DO UPDATE SET ${updates}`,
    vals
  );
  await audit(db, tbl, pk, 'sync-win', env.origin, existing, payload);
  return { status: 'applied' };
}

// Collect rows changed since a cursor (rev). Batched, FK-parent order.
async function collectChanges(db, sinceRev = 0, limit = 500, schoolId = null) {
  const out = [];
  for (const tbl of SYNC_TABLES) {
    const params = [sinceRev];
    let sql = `SELECT * FROM "${tbl}" WHERE rev > $1`;
    if (schoolId) { sql += ` AND school_id=$2`; params.push(schoolId); }
    sql += ` ORDER BY rev ASC LIMIT ${Number(limit)}`;
    const { rows } = await db.query(sql, params);
    for (const r of rows) {
      out.push({
        tbl, pk: r.id, rev: Number(r.rev), op: r.deleted ? 'delete' : 'upsert',
        ts: r.updated_at, origin: r.origin, payload: r,
      });
    }
  }
  out.sort((a, b) => a.rev - b.rev);
  return out.slice(0, limit);
}

async function audit(db, tbl, pk, action, actor, before, after) {
  try {
    await db.query(
      `INSERT INTO audit_log (tbl, pk, action, actor, before, after) VALUES ($1,$2,$3,$4,$5,$6)`,
      [tbl, pk, action, actor || null, JSON.stringify(before || null), JSON.stringify(after || null)]
    );
  } catch (e) { /* audit must never break the write path */ }
}

// ── CLIENT SIDE (Admin → Central, or Teacher → Admin) ──────────────────────────

/**
 * One push+pull cycle against a peer. Durable: outbox rows are only deleted
 * after the peer acks; pull cursor only advances after rows are applied.
 *
 * @param {object} db    local db interface ({ query })
 * @param {object} peer  { baseUrl, token, name:'central'|deviceId, schoolId }
 */
async function runSyncOnce(db, peer) {
  const result = { pushed: 0, pulled: 0, conflicts: 0, error: null };
  const http = axios.create({
    baseURL: peer.baseUrl,
    timeout: 15000,
    headers: peer.token ? { Authorization: `Bearer ${peer.token}` } : {},
  });

  try {
    // 1. PUSH — drain outbox in batches
    const { rows: batch } = await db.query(
      `SELECT * FROM outbox ORDER BY ts ASC LIMIT 200`
    );
    if (batch.length) {
      const envelopes = [];
      for (const o of batch) {
        // Re-read the live row so we push the latest snapshot (envelope payload may be null).
        const { rows } = await db.query(`SELECT * FROM "${o.tbl}" WHERE id=$1`, [o.pk]);
        if (!rows[0]) continue;
        envelopes.push({
          tbl: o.tbl, pk: o.pk, rev: Number(rows[0].rev), op: o.op,
          ts: rows[0].updated_at, origin: rows[0].origin, payload: rows[0],
        });
      }
      const { data } = await http.post('/api/sync/push', { envelopes });
      result.pushed = data.applied || 0;
      result.conflicts = data.conflicts || 0;
      // Ack: clear pushed outbox rows
      const ids = batch.map((b) => b.id);
      if (ids.length) {
        const ph = ids.map((_, i) => `$${i + 1}`).join(',');
        await db.query(`DELETE FROM outbox WHERE id IN (${ph})`, ids);
      }
    }

    // 2. PULL — fetch peer changes since our cursor, apply, advance cursor
    const { rows: stateRows } = await db.query(`SELECT * FROM sync_state WHERE peer=$1`, [peer.name]);
    const since = stateRows[0]?.last_pulled_rev || 0;
    const { data: pull } = await http.get(`/api/sync/pull`, { params: { since } });
    let maxRev = since;
    for (const env of pull.changes || []) {
      const r = await applyEnvelope(db, env);
      if (r.status === 'applied') result.pulled++;
      if (r.status === 'conflict') result.conflicts++;
      maxRev = Math.max(maxRev, Number(env.rev || 0));
    }
    await db.query(
      `INSERT INTO sync_state (peer, last_pulled_rev, last_pushed_at, updated_at)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (peer) DO UPDATE SET last_pulled_rev=EXCLUDED.last_pulled_rev,
         last_pushed_at=EXCLUDED.last_pushed_at, updated_at=EXCLUDED.updated_at`,
      [peer.name, maxRev, new Date().toISOString(), new Date().toISOString()]
    );
  } catch (e) {
    // Never throw — offline/peer-down is normal. Outbox is intact; retry next tick.
    result.error = e.code || e.message;
  }
  return result;
}

/** Start a background loop that syncs every `intervalMs` while a peer is set. */
function startSyncLoop(db, getPeer, intervalMs = 30000, onResult = () => {}) {
  let timer = null;
  const tick = async () => {
    const peer = getPeer();
    if (peer && peer.baseUrl) onResult(await runSyncOnce(db, peer));
  };
  timer = setInterval(tick, intervalMs);
  tick(); // kick immediately
  return () => clearInterval(timer);
}

module.exports = { applyEnvelope, collectChanges, runSyncOnce, startSyncLoop };
