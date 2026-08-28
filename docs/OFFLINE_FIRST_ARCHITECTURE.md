# SmartGenX — Offline-First, Multi-Platform Architecture

> Status: **design + foundation**. The architecture, schema, sync engine, API,
> auth flow and LAN discovery below are complete. The backbone code (SQLite
> driver, mDNS discovery, sync engine, Electron host) is committed as a working
> starting point. The Flutter app and Electron packaging are scaffolded here and
> require the Flutter SDK / `electron-builder` on your machine to build. Nothing
> in this document has been run end-to-end yet — treat it as the blueprint we
> iterate against, not a shipped product.

---

## 0. Guiding principle

**Local database is the source of truth during the school day. The network is an
optimization, never a dependency.** Every write succeeds against local SQLite
first and is *queued* for sync. PostgreSQL is a backup/aggregation tier — if it
is unreachable, nothing in the school stops.

```
Teacher Flutter App ──(LAN, mDNS)──► Admin Electron App ──(internet, when up)──► PostgreSQL
   local SQLite                          local SQLite                              central
   (write-first)                         (school server of record)                 (backup + reporting)
```

Three independent stores, each authoritative at its own tier, reconciled by a
single sync protocol (§5).

---

## 1. Components & responsibilities

| Component | Tech | Role | DB |
|---|---|---|---|
| **Admin app** | Electron + React/TS + embedded Node/Express | School's LAN server during school hours. Hosts the API teachers call. Owns the school's canonical dataset. | local **SQLite** (`admin.db`) |
| **Teacher app** | Flutter (Android, APK) | Attendance / marks / homework / notices on the floor. Fully usable with no network. | local **SQLite** (`teacher.db`) |
| **Central server** | Node/Express + PostgreSQL on your server | Backup, cross-school reporting, multi-device reconciliation. **Optional at runtime.** | **PostgreSQL** |

Key consequence: the Admin Electron app and the Central server **run the same
Express codebase** (this repo's `backend/`). The only difference is the database
driver behind `services/db.js` (SQLite vs Postgres) and which sync role they
play. That is what makes "works offline" tractable — we are not rewriting the
API twice.

---

## 2. Folder structure (monorepo)

```
genx2/
├── backend/                      # Express API — runs in BOTH Electron (sqlite) and cloud (pg)
│   ├── server.js                 # cloud entry (Postgres) — UNCHANGED
│   ├── server.local.js           # NEW: offline entry (SQLite) used by Electron
│   ├── routes/                   # existing routers (unchanged) + routes/sync.js (NEW)
│   ├── db/
│   │   ├── schema.sql            # Postgres DDL (existing)
│   │   └── schema.sqlite.sql     # NEW: SQLite DDL + sync tables
│   └── services/
│       ├── db.js                 # NEW: driver selector (pg | sqlite), same interface
│       ├── db-pg.js              # the old pg pool (renamed concept)
│       ├── db-sqlite.js          # NEW: better-sqlite3 driver + pg-compat shim
│       ├── discovery.js          # NEW: mDNS advertise (admin) / browse (client)
│       └── sync/
│           ├── engine.js         # NEW: outbox push/pull, LWW, retry, audit
│           └── columns.js        # NEW: JSON/boolean column registry for coercion
│
├── src/                          # React/TS admin UI (existing) — served by Electron
│
├── desktop/                      # NEW: Electron wrapper for the Admin app
│   ├── package.json              # electron + electron-builder config
│   ├── main.js                   # boots Express(sqlite) + mDNS + window
│   └── preload.js                # safe IPC bridge (no nodeIntegration in renderer)
│
├── mobile_teacher/               # NEW: Flutter Android teacher app (scaffold in §9)
│   ├── pubspec.yaml
│   └── lib/
│       ├── data/ (sqlite, outbox, models)
│       ├── net/  (discovery, api_client, sync_client)
│       └── features/ (auth, attendance, marks, homework, notices)
│
└── docs/OFFLINE_FIRST_ARCHITECTURE.md   # this file
```

Tech stack mapping to your spec: **React+TS** (`src/`), **Electron** (`desktop/`),
**Flutter** (`mobile_teacher/`), **SQLite** (`better-sqlite3` / `sqflite`),
**Node+Express** (`backend/`), **Socket.io** (real-time, §6), **mDNS/Bonjour**
(`bonjour-service` / `multicast_dns`), **Drizzle ORM** (forward path, §3.4).

---

## 3. Database strategy

### 3.1 One logical schema, two physical dialects
Every business table exists in all three stores with the **same column names**.
Postgres types map to SQLite affinities:

| Postgres | SQLite | Notes |
|---|---|---|
| `UUID DEFAULT gen_random_uuid()` | `TEXT` (id injected by driver) | driver fills `id` on INSERT (§3.3) |
| `JSONB` | `TEXT` | stored as JSON string; driver parses on read (registry in `sync/columns.js`) |
| `BOOLEAN` | `INTEGER` (0/1) | driver coerces back to `true/false` on read |
| `TIMESTAMPTZ` | `TEXT` (ISO-8601 UTC) | `DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))` |
| `NUMERIC` | `REAL` | |

### 3.2 Sync metadata (added to every syncable table)
```sql
updated_at   TEXT NOT NULL DEFAULT (...now...),  -- last local mutation (UTC ISO)
rev          INTEGER NOT NULL DEFAULT 1,          -- monotonically bumped per write
origin       TEXT,                                -- device id that last wrote
deleted      INTEGER NOT NULL DEFAULT 0           -- soft delete (tombstone) — never hard-delete syncable rows
```
Soft deletes are mandatory: a hard `DELETE` cannot be propagated to peers that
were offline when it happened. "Delete" sets `deleted=1` + bumps `rev`.

### 3.3 Sync infrastructure tables (local only)
- **`outbox`** — every local mutation appended as an envelope `{table, op, pk, payload, rev, ts}`. Drained by the sync engine; cleared on ack.
- **`audit_log`** — immutable record of who/what/when for conflict forensics and §8 security.
- **`sync_state`** — per-peer cursor: `last_pulled_rev`, `last_pushed_at`.
- **`devices`** — registered teacher devices (id, name, public key/secret hash, last_seen, revoked).

### 3.4 Drizzle ORM (forward path, not a blocker)
Your routes today use **raw parameterized SQL**. The SQLite compat driver
(§3.5) lets all of that run offline *unchanged* — that is the pragmatic path to
working software now. Drizzle is introduced incrementally for **new** code
(`backend/services/sync/*`, future modules) and gives us one typed schema that
generates both PG and SQLite migrations (`drizzle-kit generate --dialect`). We
do **not** rewrite 16 routers to Drizzle as a precondition for going offline.

### 3.5 The compatibility driver (`db-sqlite.js`)
Exposes the exact interface `services/db.js` already exports
(`query(text, params) → {rows}`, `buildSet`, `pool.query`) so it is a drop-in.
It translates at call time:
1. `$1,$2,…` → `?` with an occurrence-ordered params array (handles repeats/gaps).
2. INSERTs missing `id` → injects `crypto.randomUUID()`.
3. `RETURNING` / `SELECT` → `.all()`; other writes → `.run()`.
4. JSON columns → `JSON.parse` on read; boolean columns → `Boolean()` (registry).
5. registers `now()`/`gen_random_uuid()` SQLite functions for stray usages.

Honest caveat: a handful of routes use Postgres-only constructs (`ON CONFLICT …
RETURNING`, array ops). Those are enumerated in §10 and tested route-by-route —
the driver is a strong 90% shim, not magic.

---

## 4. API design

### 4.1 Business API (existing, unchanged)
`/api/auth`, `/api/students`, `/api/attendance`, `/api/marks`, `/api/homework`,
`/api/fees`, … Teachers hit these on the **Admin app's LAN address**
(`http://<admin-lan-ip>:5000/api/...`) discovered via mDNS — never typed.

### 4.2 Sync API (new — `routes/sync.js`)
Versioned, idempotent, batch-oriented:

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/sync/handshake` | device auth + schema version + server clock; returns `cursor` |
| `POST` | `/api/sync/push` | client uploads a batch of outbox envelopes; server applies LWW, returns per-row ack/conflict |
| `GET`  | `/api/sync/pull?since=<rev>` | server returns rows changed since client's cursor |
| `POST` | `/api/sync/ack` | client confirms applied pull; advances cursor |

Same endpoints serve **two directions**: Teacher↔Admin (over LAN) and
Admin↔Central (over internet). The engine is symmetric; only the peer base URL
and credentials differ.

### 4.3 Envelope
```json
{ "table":"attendances", "op":"upsert", "pk":"<uuid>",
  "rev": 7, "ts":"2026-06-22T04:15:00.123Z", "origin":"dev_a91…",
  "payload": { "...full row..." } }
```

---

## 5. Sync engine

### 5.1 Loop (runs on Teacher app and Admin app)
```
on (network/LAN available | timer 30s | local write):
  1. PUSH: drain outbox in batches → POST /sync/push → on ack delete envelopes
  2. PULL: GET /sync/pull?since=cursor → apply rows → POST /sync/ack → advance cursor
  3. on failure: exponential backoff, keep envelopes, retry; never drop data
```

### 5.2 Conflict resolution — Last-Writer-Wins + audit
Per row, the winner is the higher `(rev, updated_at)` tuple; ties broken by
`origin` id for determinism. The **loser is not discarded** — it is written to
`audit_log` with both versions so an admin can review. For money-sensitive
tables (`fees`, receipts) the policy is **append-only** (each payment is its own
row; balances are derived), so concurrent collections never overwrite — they sum.

### 5.3 Guarantees
- **At-least-once** delivery (idempotent upserts by `pk`+`rev` make retries safe).
- **No data loss** across power/network interruptions: outbox is durable (committed to SQLite before the HTTP call; only deleted after ack).
- **Monotonic cursors**: a crashed pull re-pulls from the last *acked* rev.

---

## 6. Real-time (Socket.io)
The Admin app runs a Socket.io server. Connected teacher apps (and the admin UI)
join a `school:<id>` room. After a successful `push` is applied, the Admin
broadcasts `data:changed {table, pks}` so other devices pull immediately instead
of waiting for the 30s timer. Socket.io is an **accelerator**; correctness never
depends on it (the timer loop is the floor).

---

## 7. Authentication flow

### 7.1 First login (online, against Admin LAN or Central)
1. `POST /api/auth/login` → returns JWT (short-lived access) + device-bound refresh.
2. Client stores: `{ jwt, refresh, userId, role, passwordVerifier }` in
   **encrypted** secure storage (Android Keystore / OS keychain).
   `passwordVerifier` = `argon2(password)` kept locally to allow **offline login**.
3. Device calls `POST /api/sync/handshake` → server inserts/validates a `devices`
   row (device registration). Unregistered/revoked devices are refused.

### 7.2 Offline login (no network)
Teacher enters password → verified against the local `passwordVerifier` → a
**local** JWT is minted from a device key. Full app access continues; all writes
queue to outbox. On reconnect, the cached refresh token re-establishes server
trust and the queue flushes.

### 7.3 Roles
`superadmin | admin | teacher` (existing). Enforced both at the API
(`requireAdmin`, etc.) and in sync (`/sync/push` rejects rows a device's role may
not write — e.g. a teacher cannot push `fees`).

---

## 8. Security
- **JWT** access + rotating refresh; access tokens short TTL.
- **RBAC** at route and sync layers (a device can only push tables its role owns).
- **Device registration**: every teacher device has a server-side `devices` row;
  revoke = instant LAN/central lockout; revoked devices fail handshake.
- **Encrypted local DB**: SQLCipher (`better-sqlite3-multiple-ciphers` on desktop,
  `sqflite_sqlcipher` on Flutter); key derived from device secret in OS keychain.
- **Transport**: LAN uses HTTP on the school subnet by default; optional
  self-signed TLS with cert pinning for the Admin server (no public CA needed).
- **Audit logging**: every mutation + every sync decision recorded in `audit_log`.

---

## 9. LAN discovery (mDNS / Bonjour / ZeroConf) — no IP, no domain
- **Admin (advertiser):** publishes `_smartgenx._tcp.local` with
  `TXT {schoolId, version, port}` via `bonjour-service` (`backend/services/discovery.js`).
- **Teacher (browser):** Flutter `multicast_dns` (or `nsd`) browses for
  `_smartgenx._tcp`, resolves the Admin's current LAN IP automatically, caches the
  last-known address, and reconnects when back on school Wi-Fi. **Teachers never
  type a URL.** If multiple admins are found, the one matching the teacher's
  `schoolId` (from login) wins.

---

## 10. Build phases & honest status

| Phase | Deliverable | Status |
|---|---|---|
| 0 | This architecture + backbone files | **in this commit** |
| 1 | SQLite driver passes every existing route (route-by-route test) | code present, **needs `npm i better-sqlite3` + test run** |
| 2 | Electron host boots Express(sqlite) + serves React build + mDNS advertise | scaffold present, **needs electron install** |
| 3 | `routes/sync.js` + `sync/engine.js` Admin↔Central reconciliation | code present, **needs integration test** |
| 4 | Flutter teacher app: offline login, attendance/marks, outbox, mDNS, sync | scaffold (§ below), **needs Flutter SDK** |
| 5 | Encryption (SQLCipher), device revocation UI, conflict-review screen | designed, not built |
| 6 | Packaging: signed Windows installer (electron-builder) + signed APK | not built |

### Known PG→SQLite gaps to verify in Phase 1
`ON CONFLICT ... RETURNING`, any `JSONB` field the frontend expects pre-parsed,
boolean round-tripping (`is_active`, `is_locked`, `is_urgent`), `now()` in route
SQL, and `gen_random_uuid()` defaults. All are handled by the driver/registry but
must be confirmed per table.

---

## 11. Required dependencies

**Desktop / backend**
```
npm i better-sqlite3 bonjour-service socket.io
npm i -D electron electron-builder
# optional forward path: drizzle-orm drizzle-kit
```

**Flutter teacher app** (`pubspec.yaml`)
```
sqflite, path, dio, multicast_dns, connectivity_plus,
flutter_secure_storage, provider (or riverpod), workmanager, uuid
```
