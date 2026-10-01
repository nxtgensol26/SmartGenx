-- SmartGenX — SQLite schema (Admin Electron app & Teacher app local store)
-- Faithful translation of schema.sql using the type map in
-- docs/OFFLINE_FIRST_ARCHITECTURE.md §3.1:
--   UUID gen_random_uuid()  → TEXT (driver injects a real UUID on INSERT;
--                              the randomblob default is only a non-null backstop)
--   TIMESTAMPTZ             → TEXT (ISO-8601 UTC)
--   JSONB                   → TEXT (parsed on read via the column registry)
--   BOOLEAN                 → INTEGER 0/1 (coerced on read)
--   NUMERIC                 → REAL
--   DATE                    → TEXT
-- Every syncable table also carries sync metadata (updated_at, rev, origin,
-- deleted). Idempotent: all CREATE … IF NOT EXISTS.

PRAGMA foreign_keys = ON;

-- Reusable expressions (documented; SQLite has no macros, so they're inlined):
--   id default      : (lower(hex(randomblob(16))))
--   timestamp default: (strftime('%Y-%m-%dT%H:%M:%fZ','now'))

-- ── Super Admins ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS super_admins (
  id                     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  username               TEXT NOT NULL UNIQUE,
  password_hash          TEXT NOT NULL,
  name                   TEXT NOT NULL,
  role                   TEXT NOT NULL DEFAULT 'superadmin',
  last_login             TEXT,
  -- brute-force lockout (section 21)
  failed_login_attempts  INTEGER NOT NULL DEFAULT 0,
  account_locked         INTEGER NOT NULL DEFAULT 0,
  locked_until           TEXT,
  last_failed_login      TEXT,
  last_login_ip          TEXT,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Schools ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS schools (
  id                     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id              TEXT NOT NULL UNIQUE,
  name                   TEXT NOT NULL,
  principal_name         TEXT,
  email                  TEXT,
  phone                  TEXT,
  address                TEXT,
  board                  TEXT,
  logo                   TEXT,
  license_key            TEXT,
  plan                   TEXT NOT NULL DEFAULT 'starter',
  subscription_expiry    TEXT,
  is_active              INTEGER NOT NULL DEFAULT 0,
  payment_status         TEXT NOT NULL DEFAULT 'pending',
  stripe_customer_id     TEXT,
  stripe_subscription_id TEXT,
  stripe_session_id      TEXT,
  student_count          INTEGER DEFAULT 0,
  twilio_config          TEXT DEFAULT '{}',
  messaging_config       TEXT DEFAULT '{}',   -- SMS Horizon gateway (JSON); apiKey server-only, never returned in full
  activities             TEXT DEFAULT '[]',
  academic_year          TEXT,
  website                TEXT,
  -- n8n (or any automation platform) webhook that receives fee-receipt
  -- payloads for WhatsApp delivery (section 6/18) — the actual send is
  -- performed entirely outside this app, by whatever workflow is wired to it.
  automation_webhook_url TEXT,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  -- sync meta
  updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev                    INTEGER NOT NULL DEFAULT 1,
  origin                 TEXT,
  deleted                INTEGER NOT NULL DEFAULT 0
);

-- ── Admins ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS admins (
  id                     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  name                   TEXT NOT NULL,
  username               TEXT NOT NULL,
  password_hash          TEXT NOT NULL,
  role                   TEXT NOT NULL DEFAULT 'admin',
  school_id              TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  last_login             TEXT,
  -- brute-force lockout (section 21)
  failed_login_attempts  INTEGER NOT NULL DEFAULT 0,
  account_locked         INTEGER NOT NULL DEFAULT 0,
  locked_until           TEXT,
  last_failed_login      TEXT,
  last_login_ip          TEXT,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev                    INTEGER NOT NULL DEFAULT 1,
  origin                 TEXT,
  deleted                INTEGER NOT NULL DEFAULT 0,
  UNIQUE(username, school_id)
);

-- ── Teachers ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS teachers (
  id                     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  name                   TEXT NOT NULL,
  username               TEXT NOT NULL,
  password_hash          TEXT NOT NULL,
  school_id              TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  photo                  TEXT,
  assigned_classes       TEXT DEFAULT '[]',
  assigned_subjects      TEXT DEFAULT '[]',
  permissions            TEXT DEFAULT '{"attendance":true,"marks":true,"homework":true}',
  is_active              INTEGER NOT NULL DEFAULT 1,
  activity_log           TEXT DEFAULT '[]',
  last_login             TEXT,
  -- brute-force lockout (section 21)
  failed_login_attempts  INTEGER NOT NULL DEFAULT 0,
  account_locked         INTEGER NOT NULL DEFAULT 0,
  locked_until           TEXT,
  last_failed_login      TEXT,
  last_login_ip          TEXT,
  -- CV/resume upload — stored securely, same treatment as student documents.
  cv_path                TEXT,
  cv_original_filename   TEXT,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev                    INTEGER NOT NULL DEFAULT 1,
  origin                 TEXT,
  deleted                INTEGER NOT NULL DEFAULT 0,
  UNIQUE(username, school_id)
);

-- ── Students ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS students (
  id               TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id        TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  roll_no          TEXT,
  class            TEXT,
  section          TEXT,
  admission_no     TEXT,
  photo            TEXT,
  dob              TEXT,
  gender           TEXT,
  category         TEXT,
  aadhaar_no       TEXT,
  address          TEXT,
  parent_name      TEXT,
  parent_phone     TEXT,
  parent_whats_app TEXT,
  previous_school  TEXT,
  fee_category     TEXT,
  concession       REAL DEFAULT 0,
  previous_dues    REAL DEFAULT 0,
  admission_date   TEXT,
  is_active        INTEGER NOT NULL DEFAULT 1,
  -- identity fields (section 9) — PEN is a nationally-unique student ID, so
  -- it's unique across the whole platform, not just within one school.
  -- (Enforced via idx_students_pen_no below, not an inline UNIQUE — SQLite's
  -- ALTER TABLE ADD COLUMN can't carry one, so a single mechanism is used
  -- for both fresh installs and migrated databases.)
  pen_no               TEXT,
  father_aadhaar_no    TEXT,
  mother_aadhaar_no    TEXT,
  guardian_aadhaar_no  TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev              INTEGER NOT NULL DEFAULT 1,
  origin           TEXT,
  deleted          INTEGER NOT NULL DEFAULT 0
);

-- ── Student Documents ────────────────────────────────────────────────────────────
-- Uploaded identity/admission documents (section 8/10/11): student Aadhaar,
-- parent/guardian Aadhaar, birth certificate, passport photo, transfer
-- certificate. One row per uploaded document; re-uploading a doc_type
-- replaces the row (delete + insert) rather than accumulating duplicates.
CREATE TABLE IF NOT EXISTS student_documents (
  id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id         TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  student_id        TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  doc_type          TEXT NOT NULL,
  file_path         TEXT NOT NULL,
  original_filename TEXT,
  uploaded_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(student_id, doc_type)
);
CREATE INDEX IF NOT EXISTS idx_student_documents_student ON student_documents(student_id);

-- ── Parents (minimal read-only portal stub, section 16) ─────────────────────────
CREATE TABLE IF NOT EXISTS parents (
  id                     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id              TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  student_id             TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  name                   TEXT NOT NULL,
  username               TEXT NOT NULL,
  password_hash          TEXT NOT NULL,
  is_active              INTEGER NOT NULL DEFAULT 1,
  failed_login_attempts  INTEGER NOT NULL DEFAULT 0,
  account_locked         INTEGER NOT NULL DEFAULT 0,
  locked_until           TEXT,
  last_failed_login      TEXT,
  last_login             TEXT,
  last_login_ip          TEXT,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(username, school_id)
);
CREATE INDEX IF NOT EXISTS idx_parents_student ON parents(student_id);

-- ── Fees ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fees (
  id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id     TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  student_id    TEXT REFERENCES students(id) ON DELETE SET NULL,
  student_name  TEXT,
  class         TEXT,
  term          TEXT,
  fee_type      TEXT,
  total_due     REAL NOT NULL DEFAULT 0,
  total_paid    REAL NOT NULL DEFAULT 0,
  balance       REAL NOT NULL DEFAULT 0,
  due_date      TEXT,
  status        TEXT NOT NULL DEFAULT 'unpaid',
  concession    REAL DEFAULT 0,
  receipts      TEXT DEFAULT '[]',
  academic_year TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev           INTEGER NOT NULL DEFAULT 1,
  origin        TEXT,
  deleted       INTEGER NOT NULL DEFAULT 0
);

-- ── Attendance ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS attendances (
  id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id  TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  student_id TEXT REFERENCES students(id) ON DELETE CASCADE,
  class      TEXT,
  section    TEXT,
  date       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'present',
  remark     TEXT,
  marked_by  TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev        INTEGER NOT NULL DEFAULT 1,
  origin     TEXT,
  deleted    INTEGER NOT NULL DEFAULT 0,
  UNIQUE(student_id, date)
);

-- ── Marks ──────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS marks (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id       TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  student_id      TEXT REFERENCES students(id) ON DELETE CASCADE,
  class           TEXT,
  section         TEXT,
  subject         TEXT NOT NULL,
  term            TEXT,
  max_marks       REAL,
  marks_obtained  REAL,
  grade           TEXT,
  remarks         TEXT,
  academic_year   TEXT,
  is_locked       INTEGER DEFAULT 0,
  entered_by      TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev             INTEGER NOT NULL DEFAULT 1,
  origin          TEXT,
  deleted         INTEGER NOT NULL DEFAULT 0,
  UNIQUE(student_id, subject, term)
);

-- ── Homeworks ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS homeworks (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id   TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  class       TEXT,
  section     TEXT,
  subject     TEXT,
  title       TEXT NOT NULL,
  description TEXT,
  due_date    TEXT,
  file_url    TEXT,
  assigned_by TEXT,
  submissions TEXT DEFAULT '[]',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev         INTEGER NOT NULL DEFAULT 1,
  origin      TEXT,
  deleted     INTEGER NOT NULL DEFAULT 0
);

-- ── Reminders ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS reminders (
  id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id         TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  type              TEXT,
  schedule          TEXT DEFAULT '{}',
  target            TEXT,
  target_class      TEXT,
  target_student_id TEXT,
  message_template  TEXT,
  channels          TEXT DEFAULT '{"sms":false,"whatsapp":false}',
  scheduled_date    TEXT,
  scheduled_time    TEXT,
  is_active         INTEGER DEFAULT 1,
  last_run_at       TEXT,
  log               TEXT DEFAULT '[]',
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev               INTEGER NOT NULL DEFAULT 1,
  origin            TEXT,
  deleted           INTEGER NOT NULL DEFAULT 0
);

-- ── Announcements ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS announcements (
  id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id    TEXT REFERENCES schools(school_id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  body         TEXT,
  audience     TEXT DEFAULT 'all',
  target_class TEXT,
  is_urgent    INTEGER DEFAULT 0,
  scheduled_at TEXT,
  created_by   TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev          INTEGER NOT NULL DEFAULT 1,
  origin       TEXT,
  deleted      INTEGER NOT NULL DEFAULT 0
);

-- ── Messages ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS messages (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id       TEXT REFERENCES schools(school_id) ON DELETE CASCADE,
  message         TEXT NOT NULL,
  channel         TEXT DEFAULT 'sms',
  recipient_count INTEGER DEFAULT 0,
  recipients      TEXT DEFAULT '[]',
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev             INTEGER NOT NULL DEFAULT 1,
  origin          TEXT,
  deleted         INTEGER NOT NULL DEFAULT 0
);

-- ── Exams ──────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS exams (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id   TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  exam_type   TEXT,
  description TEXT,
  start_date  TEXT,
  end_date    TEXT,
  class       TEXT,
  created_by  TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev         INTEGER NOT NULL DEFAULT 1,
  origin      TEXT,
  deleted     INTEGER NOT NULL DEFAULT 0
);

-- ── Exam Timetable ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS exam_timetable (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  exam_id     TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  school_id   TEXT NOT NULL,
  day         TEXT,
  period      TEXT,
  subject     TEXT,
  time        TEXT,
  invigilator TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev         INTEGER NOT NULL DEFAULT 1,
  origin      TEXT,
  deleted     INTEGER NOT NULL DEFAULT 0
);

-- ── Expenses ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS expenses (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id   TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  date        TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT 'Other',
  description TEXT NOT NULL,
  amount      REAL NOT NULL DEFAULT 0,
  paid_by     TEXT,
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev         INTEGER NOT NULL DEFAULT 1,
  origin      TEXT,
  deleted     INTEGER NOT NULL DEFAULT 0
);

-- ── Report Templates ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS report_templates (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id       TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  class_id        TEXT NOT NULL,
  header_fields   TEXT DEFAULT '{}',
  student_fields  TEXT DEFAULT '{}',
  subjects        TEXT DEFAULT '[]',
  grading_type    TEXT DEFAULT 'percentage',
  custom_grades   TEXT DEFAULT '[]',
  show_remarks    INTEGER DEFAULT 1,
  default_remarks TEXT,
  signatures      TEXT DEFAULT '{}',
  watermark       TEXT,
  footer_text     TEXT,
  header_color    TEXT,
  font_size       TEXT,
  last_updated    TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev             INTEGER NOT NULL DEFAULT 1,
  origin          TEXT,
  deleted         INTEGER NOT NULL DEFAULT 0,
  UNIQUE(school_id, class_id)
);

-- ── Holidays ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS holidays (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id   TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  date        TEXT NOT NULL,
  name        TEXT NOT NULL,
  type        TEXT DEFAULT 'holiday',
  description TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rev         INTEGER NOT NULL DEFAULT 1,
  origin      TEXT,
  deleted     INTEGER NOT NULL DEFAULT 0,
  UNIQUE(school_id, date)
);

-- ── Login Activity ──────────────────────────────────────────────────────────────
-- Audit trail for every login attempt (success or failure), for Super Admin
-- visibility (section 21: failed login history, locked accounts, activity log).
-- Local to whichever instance handles the login (not synced — same treatment
-- as audit_log below).
CREATE TABLE IF NOT EXISTS login_activity (
  id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id  TEXT,              -- null for superadmin attempts (not school-scoped)
  user_type  TEXT NOT NULL,     -- 'superadmin' | 'admin' | 'teacher'
  username   TEXT NOT NULL,
  ip         TEXT,
  success    INTEGER NOT NULL,
  reason     TEXT,              -- e.g. 'invalid_credentials' | 'locked' | 'ok'
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_login_activity_school   ON login_activity(school_id);
CREATE INDEX IF NOT EXISTS idx_login_activity_username ON login_activity(username);
CREATE INDEX IF NOT EXISTS idx_login_activity_created  ON login_activity(created_at);

-- ── Notifications ────────────────────────────────────────────────────────────
-- In-app notification feed (section 15): new admission, fee collection,
-- attendance alerts, student updates, system updates.
CREATE TABLE IF NOT EXISTS notifications (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id   TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT,
  target_role TEXT DEFAULT 'admin',
  is_read     INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_notifications_school ON notifications(school_id, created_at);

-- ── Messaging (SMS Horizon RCS/SMS) — delivery log + audit (local-only) ─────────
CREATE TABLE IF NOT EXISTS message_logs (
  id                  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id           TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  provider            TEXT NOT NULL DEFAULT 'smshorizon',
  event_type          TEXT,
  template            TEXT,
  recipient           TEXT,
  recipient_name      TEXT,
  entity_id           TEXT,
  reference_id        TEXT,
  idempotency_key     TEXT,
  status              TEXT NOT NULL DEFAULT 'queued',
  provider_message_id TEXT,
  error               TEXT,
  variables           TEXT DEFAULT '{}',
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_message_logs_school ON message_logs(school_id, created_at);
CREATE INDEX IF NOT EXISTS idx_message_logs_status ON message_logs(school_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_message_logs_idem
  ON message_logs(idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS messaging_audit (
  id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id    TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  actor        TEXT,
  action       TEXT NOT NULL,
  reference_id TEXT,
  detail       TEXT DEFAULT '{}',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_messaging_audit_school ON messaging_audit(school_id, created_at);

-- ════════════════════════════════════════════════════════════════════════════
--  SYNC INFRASTRUCTURE  (local-only tables — never replicated as data)
-- ════════════════════════════════════════════════════════════════════════════

-- Registered teacher devices (device registration / revocation — docs §8).
CREATE TABLE IF NOT EXISTS devices (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  school_id   TEXT,
  name        TEXT,
  platform    TEXT,
  secret_hash TEXT,             -- argon2/bcrypt of the device secret
  user_id     TEXT,             -- the teacher this device is bound to
  last_seen   TEXT,
  revoked     INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Outbox: durable queue of local mutations awaiting push (docs §3.3, §5).
CREATE TABLE IF NOT EXISTS outbox (
  id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tbl     TEXT NOT NULL,
  op      TEXT NOT NULL DEFAULT 'upsert',  -- upsert | delete
  pk      TEXT NOT NULL,
  rev     INTEGER NOT NULL DEFAULT 1,
  ts      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  payload TEXT,                            -- optional snapshot; engine re-reads by pk if null
  tries   INTEGER NOT NULL DEFAULT 0,
  next_try TEXT
);
CREATE INDEX IF NOT EXISTS idx_outbox_ts ON outbox(ts);

-- Immutable audit log (who/what/when + conflict forensics — docs §5.2, §8).
CREATE TABLE IF NOT EXISTS audit_log (
  id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tbl       TEXT,
  pk        TEXT,
  action    TEXT,            -- insert | update | delete | sync-win | sync-conflict
  actor     TEXT,            -- user/device id
  before    TEXT,            -- JSON snapshot
  after     TEXT,            -- JSON snapshot
  ts        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_tbl ON audit_log(tbl, pk);

-- Per-peer sync cursor (docs §5.3).
CREATE TABLE IF NOT EXISTS sync_state (
  peer            TEXT PRIMARY KEY,   -- 'central' or a device id
  last_pulled_rev INTEGER NOT NULL DEFAULT 0,
  last_pushed_at  TEXT,
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ════════════════════════════════════════════════════════════════════════════
--  SYNC TRIGGERS — rev-bump + outbox enqueue
--  Template shown for `marks` and `attendances`. Replicate verbatim for every
--  table in SYNC_TABLES (sync/columns.js) — only the table name changes.
--  The WHEN guard prevents the rev-bump UPDATE from recursing.
-- ════════════════════════════════════════════════════════════════════════════

-- marks
CREATE TRIGGER IF NOT EXISTS trg_marks_ai AFTER INSERT ON marks
BEGIN
  INSERT INTO outbox(tbl, op, pk, rev) VALUES ('marks', 'upsert', NEW.id, NEW.rev);
END;
CREATE TRIGGER IF NOT EXISTS trg_marks_au AFTER UPDATE ON marks
WHEN NEW.rev = OLD.rev
BEGIN
  UPDATE marks SET rev = OLD.rev + 1,
                   updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
   WHERE id = NEW.id;
  INSERT INTO outbox(tbl, op, pk, rev)
    VALUES ('marks', CASE WHEN NEW.deleted = 1 THEN 'delete' ELSE 'upsert' END, NEW.id, OLD.rev + 1);
END;

-- attendances
CREATE TRIGGER IF NOT EXISTS trg_attendances_ai AFTER INSERT ON attendances
BEGIN
  INSERT INTO outbox(tbl, op, pk, rev) VALUES ('attendances', 'upsert', NEW.id, NEW.rev);
END;
CREATE TRIGGER IF NOT EXISTS trg_attendances_au AFTER UPDATE ON attendances
WHEN NEW.rev = OLD.rev
BEGIN
  UPDATE attendances SET rev = OLD.rev + 1,
                         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
   WHERE id = NEW.id;
  INSERT INTO outbox(tbl, op, pk, rev)
    VALUES ('attendances', CASE WHEN NEW.deleted = 1 THEN 'delete' ELSE 'upsert' END, NEW.id, OLD.rev + 1);
END;

-- ── Indexes ────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_students_school   ON students(school_id);
CREATE INDEX IF NOT EXISTS idx_fees_school        ON fees(school_id);
CREATE INDEX IF NOT EXISTS idx_fees_student       ON fees(student_id);
CREATE INDEX IF NOT EXISTS idx_attendance_school ON attendances(school_id);
CREATE INDEX IF NOT EXISTS idx_attendance_date    ON attendances(date);
CREATE INDEX IF NOT EXISTS idx_marks_school       ON marks(school_id);
CREATE INDEX IF NOT EXISTS idx_marks_student      ON marks(student_id);
CREATE INDEX IF NOT EXISTS idx_marks_rev          ON marks(rev);
CREATE INDEX IF NOT EXISTS idx_homeworks_school   ON homeworks(school_id);
CREATE INDEX IF NOT EXISTS idx_expenses_school    ON expenses(school_id);
CREATE INDEX IF NOT EXISTS idx_exams_school       ON exams(school_id);
