-- SmartGenX PostgreSQL Schema
-- Run this once on your PostgreSQL server to create all tables.
-- Requires PostgreSQL 13+ (uses gen_random_uuid())

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Super Admins ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS super_admins (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username               TEXT NOT NULL UNIQUE,
  password_hash          TEXT NOT NULL,
  name                   TEXT NOT NULL,
  role                   TEXT NOT NULL DEFAULT 'superadmin',
  last_login             TIMESTAMPTZ,
  -- brute-force lockout (section 21)
  failed_login_attempts  INTEGER NOT NULL DEFAULT 0,
  account_locked         BOOLEAN NOT NULL DEFAULT false,
  locked_until           TIMESTAMPTZ,
  last_failed_login      TIMESTAMPTZ,
  last_login_ip          TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Migration helper (run if table already exists):
-- ALTER TABLE super_admins ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE super_admins ADD COLUMN IF NOT EXISTS account_locked BOOLEAN NOT NULL DEFAULT false;
-- ALTER TABLE super_admins ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
-- ALTER TABLE super_admins ADD COLUMN IF NOT EXISTS last_failed_login TIMESTAMPTZ;
-- ALTER TABLE super_admins ADD COLUMN IF NOT EXISTS last_login_ip TEXT;

-- ── Schools ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS schools (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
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
  subscription_expiry    TIMESTAMPTZ,
  is_active              BOOLEAN NOT NULL DEFAULT false,
  payment_status         TEXT NOT NULL DEFAULT 'pending',
  stripe_customer_id     TEXT,
  stripe_subscription_id TEXT,
  stripe_session_id      TEXT,
  student_count          INTEGER DEFAULT 0,
  twilio_config          JSONB DEFAULT '{}',
  -- Per-school SMS Horizon RCS/SMS gateway config (section: Messaging Gateway).
  -- Shape: { provider:'smshorizon'|'disabled', apiBaseUrl, apiKey (SECRET, server-only),
  --   senderId, authScheme:'bearer'|'apikey-header'|'query', authHeaderName, enabled:bool,
  --   countryCode:'91', templates:{ feeReminder:'TPL', feePaymentConfirmation:'TPL', ... } }
  -- apiKey is NEVER returned to the client in full — only masked (last 4).
  messaging_config       JSONB DEFAULT '{}',
  activities             JSONB DEFAULT '[]',
  academic_year          TEXT,
  website                TEXT,
  -- n8n (or any automation platform) webhook that receives fee-receipt
  -- payloads for WhatsApp delivery (section 6/18) — the actual send is
  -- performed entirely outside this app, by whatever workflow is wired to it.
  automation_webhook_url TEXT,
  -- In-app automation settings (section: EXE automations) — per-school config
  -- for scheduled fee reminders, attendance alerts, exam reminders and holiday
  -- notices. Shape: { feeReminders: {enabled,time}, attendanceAlerts: {...},
  -- examReminders: {enabled,time,daysBefore}, holidayNotices: {enabled,time},
  -- autoReceipt: {enabled}, _runs: {<job>: 'YYYY-MM-DD'} }
  automations            JSONB NOT NULL DEFAULT '{}',
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- payment_status values: 'pending' | 'active' | 'cancelled' | 'payment_failed'

-- Migration helper (run if table already exists):
-- ALTER TABLE schools ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending';
-- ALTER TABLE schools ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT;
-- ALTER TABLE schools ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT;
-- ALTER TABLE schools ADD COLUMN IF NOT EXISTS stripe_session_id TEXT;
-- ALTER TABLE schools ADD COLUMN IF NOT EXISTS website TEXT;
-- ALTER TABLE schools ADD COLUMN IF NOT EXISTS automation_webhook_url TEXT;
-- ALTER TABLE schools ADD COLUMN IF NOT EXISTS activities JSONB DEFAULT '[]';
-- ALTER TABLE schools ADD COLUMN IF NOT EXISTS academic_year TEXT;
-- UPDATE schools SET is_active=true, payment_status='active' WHERE is_active=true;

-- ── Admins ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS admins (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                   TEXT NOT NULL,
  username               TEXT NOT NULL,
  password_hash          TEXT NOT NULL,
  role                   TEXT NOT NULL DEFAULT 'admin',
  school_id              TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  last_login             TIMESTAMPTZ,
  -- brute-force lockout (section 21)
  failed_login_attempts  INTEGER NOT NULL DEFAULT 0,
  account_locked         BOOLEAN NOT NULL DEFAULT false,
  locked_until           TIMESTAMPTZ,
  last_failed_login      TIMESTAMPTZ,
  last_login_ip          TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(username, school_id)
);
-- Migration helper (run if table already exists):
-- ALTER TABLE admins ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE admins ADD COLUMN IF NOT EXISTS account_locked BOOLEAN NOT NULL DEFAULT false;
-- ALTER TABLE admins ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
-- ALTER TABLE admins ADD COLUMN IF NOT EXISTS last_failed_login TIMESTAMPTZ;
-- ALTER TABLE admins ADD COLUMN IF NOT EXISTS last_login_ip TEXT;

-- ── Teachers ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS teachers (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                   TEXT NOT NULL,
  username               TEXT NOT NULL,
  password_hash          TEXT NOT NULL,
  school_id              TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  photo                  TEXT,
  assigned_classes       JSONB DEFAULT '[]',
  assigned_subjects      JSONB DEFAULT '[]',
  permissions            JSONB DEFAULT '{"attendance":true,"marks":true,"homework":true}',
  is_active              BOOLEAN NOT NULL DEFAULT true,
  activity_log           JSONB DEFAULT '[]',
  last_login             TIMESTAMPTZ,
  -- brute-force lockout (section 21)
  failed_login_attempts  INTEGER NOT NULL DEFAULT 0,
  account_locked         BOOLEAN NOT NULL DEFAULT false,
  locked_until           TIMESTAMPTZ,
  last_failed_login      TIMESTAMPTZ,
  last_login_ip          TEXT,
  -- CV/resume upload — stored securely, same treatment as student documents.
  cv_path                TEXT,
  cv_original_filename   TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(username, school_id)
);
-- Migration helper (run if table already exists):
-- ALTER TABLE teachers ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE teachers ADD COLUMN IF NOT EXISTS account_locked BOOLEAN NOT NULL DEFAULT false;
-- ALTER TABLE teachers ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
-- ALTER TABLE teachers ADD COLUMN IF NOT EXISTS last_failed_login TIMESTAMPTZ;
-- ALTER TABLE teachers ADD COLUMN IF NOT EXISTS last_login_ip TEXT;
-- ALTER TABLE teachers ADD COLUMN IF NOT EXISTS cv_path TEXT;
-- ALTER TABLE teachers ADD COLUMN IF NOT EXISTS cv_original_filename TEXT;

-- ── Students ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS students (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id       TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  roll_no         TEXT,
  class           TEXT,
  section         TEXT,
  admission_no    TEXT,
  photo           TEXT,
  dob             DATE,
  gender          TEXT,
  category        TEXT,
  aadhaar_no      TEXT,
  address         TEXT,
  parent_name     TEXT,
  parent_phone    TEXT,
  parent_whats_app TEXT,
  previous_school TEXT,
  fee_category    TEXT,
  concession      NUMERIC DEFAULT 0,
  previous_dues   NUMERIC DEFAULT 0,
  admission_date  DATE,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  -- identity fields (section 9) — PEN is a nationally-unique student ID, so
  -- it's unique across the whole platform, not just within one school.
  pen_no              TEXT UNIQUE,
  father_aadhaar_no    TEXT,
  mother_aadhaar_no    TEXT,
  guardian_aadhaar_no  TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Migration helper (run if table already exists):
-- ALTER TABLE students ADD COLUMN IF NOT EXISTS pen_no TEXT UNIQUE;
-- ALTER TABLE students ADD COLUMN IF NOT EXISTS father_aadhaar_no TEXT;
-- ALTER TABLE students ADD COLUMN IF NOT EXISTS mother_aadhaar_no TEXT;
-- ALTER TABLE students ADD COLUMN IF NOT EXISTS guardian_aadhaar_no TEXT;

-- ── Student Documents ──────────────────────────────────────────────────────────
-- Uploaded identity/admission documents (section 8/10/11): student Aadhaar,
-- parent/guardian Aadhaar, birth certificate, passport photo, transfer
-- certificate. One row per uploaded document; re-uploading a doc_type
-- replaces the row (delete + insert) rather than accumulating duplicates.
CREATE TABLE IF NOT EXISTS student_documents (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id         TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  student_id        UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  doc_type          TEXT NOT NULL, -- student_aadhaar | parent_aadhaar | birth_certificate | photo | transfer_certificate
  file_path         TEXT NOT NULL,
  original_filename TEXT,
  uploaded_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(student_id, doc_type)
);
CREATE INDEX IF NOT EXISTS idx_student_documents_student ON student_documents(student_id);

-- ── Parents (minimal read-only portal stub, section 16) ─────────────────────────
-- One parent account = one linked student. Reuses the same brute-force
-- lockout lifecycle (section 21) as admins/teachers via the generic
-- verifyCredentials() helper in auth.js.
CREATE TABLE IF NOT EXISTS parents (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id              TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  student_id             UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  name                   TEXT NOT NULL,
  username               TEXT NOT NULL,
  password_hash          TEXT NOT NULL,
  is_active              BOOLEAN NOT NULL DEFAULT true,
  failed_login_attempts  INTEGER NOT NULL DEFAULT 0,
  account_locked         BOOLEAN NOT NULL DEFAULT false,
  locked_until           TIMESTAMPTZ,
  last_failed_login      TIMESTAMPTZ,
  last_login             TIMESTAMPTZ,
  last_login_ip          TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(username, school_id)
);
CREATE INDEX IF NOT EXISTS idx_parents_student ON parents(student_id);

-- ── Fees ──────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fees (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id     TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  student_id    UUID REFERENCES students(id) ON DELETE SET NULL,
  student_name  TEXT,
  class         TEXT,
  term          TEXT,
  fee_type      TEXT,
  total_due     NUMERIC NOT NULL DEFAULT 0,
  total_paid    NUMERIC NOT NULL DEFAULT 0,
  balance       NUMERIC NOT NULL DEFAULT 0,
  due_date      DATE,
  status        TEXT NOT NULL DEFAULT 'unpaid',
  concession    NUMERIC DEFAULT 0,
  receipts      JSONB DEFAULT '[]',
  academic_year TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Attendance ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS attendances (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id  TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  student_id UUID REFERENCES students(id) ON DELETE CASCADE,
  class      TEXT,
  section    TEXT,
  date       DATE NOT NULL,
  status     TEXT NOT NULL DEFAULT 'present',
  remark     TEXT,
  marked_by  UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(student_id, date)
);

-- ── Marks ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS marks (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id       TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  student_id      UUID REFERENCES students(id) ON DELETE CASCADE,
  class           TEXT,
  section         TEXT,
  subject         TEXT NOT NULL,
  term            TEXT,
  max_marks       NUMERIC,
  marks_obtained  NUMERIC,
  grade           TEXT,
  remarks         TEXT,
  academic_year   TEXT,
  is_locked       BOOLEAN DEFAULT false,
  entered_by      UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(student_id, subject, term)
);

-- ── Homeworks ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS homeworks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  class       TEXT,
  section     TEXT,
  subject     TEXT,
  title       TEXT NOT NULL,
  description TEXT,
  due_date    DATE,
  file_url    TEXT,
  assigned_by UUID,
  submissions JSONB DEFAULT '[]',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Reminders ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS reminders (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id         TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  type              TEXT,
  schedule          JSONB DEFAULT '{}',
  target            TEXT,
  target_class      TEXT,
  target_student_id UUID,
  message_template  TEXT,
  channels          JSONB DEFAULT '{"sms":false,"whatsapp":false}',
  scheduled_date    DATE,
  scheduled_time    TEXT,
  is_active         BOOLEAN DEFAULT true,
  last_run_at       TIMESTAMPTZ,
  log               JSONB DEFAULT '[]',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Announcements ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS announcements (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id    TEXT REFERENCES schools(school_id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  body         TEXT,
  audience     TEXT DEFAULT 'all',
  target_class TEXT,
  is_urgent    BOOLEAN DEFAULT false,
  scheduled_at TIMESTAMPTZ,
  created_by   UUID,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Messages ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id       TEXT REFERENCES schools(school_id) ON DELETE CASCADE,
  message         TEXT NOT NULL,
  channel         TEXT DEFAULT 'sms',
  recipient_count INTEGER DEFAULT 0,
  recipients      JSONB DEFAULT '[]',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Exams ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS exams (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  exam_type   TEXT,
  description TEXT,
  start_date  DATE,
  end_date    DATE,
  class       TEXT,
  created_by  UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Exam Timetable ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS exam_timetable (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id     UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  school_id   TEXT NOT NULL,
  day         TEXT,
  period      TEXT,
  subject     TEXT,
  time        TEXT,
  invigilator TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Expenses ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS expenses (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  date        DATE NOT NULL,
  category    TEXT NOT NULL DEFAULT 'Other',
  description TEXT NOT NULL,
  amount      NUMERIC NOT NULL DEFAULT 0,
  paid_by     TEXT,
  notes       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Report Templates ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS report_templates (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id       TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  class_id        TEXT NOT NULL,
  header_fields   JSONB DEFAULT '{}',
  student_fields  JSONB DEFAULT '{}',
  subjects        JSONB DEFAULT '[]',
  grading_type    TEXT DEFAULT 'percentage',
  custom_grades   JSONB DEFAULT '[]',
  show_remarks    BOOLEAN DEFAULT true,
  default_remarks TEXT,
  signatures      JSONB DEFAULT '{}',
  watermark       TEXT,
  footer_text     TEXT,
  header_color    TEXT,
  font_size       TEXT,
  last_updated    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(school_id, class_id)
);

-- ── Holidays ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS holidays (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  date        DATE NOT NULL,
  name        TEXT NOT NULL,
  type        TEXT DEFAULT 'holiday',  -- 'holiday' | 'event' | 'break'
  description TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(school_id, date)
);
CREATE INDEX IF NOT EXISTS idx_holidays_school_date ON holidays(school_id, date);

-- ── Login Activity ────────────────────────────────────────────────────────────
-- Audit trail for every login attempt (success or failure), for Super Admin
-- visibility (section 21: failed login history, locked accounts, activity log).
CREATE TABLE IF NOT EXISTS login_activity (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id  TEXT,              -- null for superadmin attempts (not school-scoped)
  user_type  TEXT NOT NULL,     -- 'superadmin' | 'admin' | 'teacher'
  username   TEXT NOT NULL,
  ip         TEXT,
  success    BOOLEAN NOT NULL,
  reason     TEXT,              -- e.g. 'invalid_credentials' | 'locked' | 'ok'
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_login_activity_school   ON login_activity(school_id);
CREATE INDEX IF NOT EXISTS idx_login_activity_username ON login_activity(username);
CREATE INDEX IF NOT EXISTS idx_login_activity_created  ON login_activity(created_at);

-- ── Notifications ────────────────────────────────────────────────────────────
-- In-app notification feed (section 15): new admission, fee collection,
-- attendance alerts, student updates, system updates.
CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  type        TEXT NOT NULL, -- 'admission' | 'fee' | 'attendance' | 'student' | 'system'
  title       TEXT NOT NULL,
  body        TEXT,
  target_role TEXT DEFAULT 'admin', -- who should see it: 'admin' | 'teacher' | 'all'
  is_read     BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_school ON notifications(school_id, created_at);

-- ── Licenses ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS licenses (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key          TEXT NOT NULL UNIQUE,
  school_id    TEXT REFERENCES schools(school_id) ON DELETE SET NULL,
  plan         TEXT,
  expires_at   TIMESTAMPTZ,
  max_students INTEGER,
  issued_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Indexes for performance ───────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_students_school   ON students(school_id);
CREATE INDEX IF NOT EXISTS idx_fees_school       ON fees(school_id);
CREATE INDEX IF NOT EXISTS idx_fees_student      ON fees(student_id);
CREATE INDEX IF NOT EXISTS idx_attendance_school ON attendances(school_id);
CREATE INDEX IF NOT EXISTS idx_attendance_date   ON attendances(date);
CREATE INDEX IF NOT EXISTS idx_marks_school      ON marks(school_id);
CREATE INDEX IF NOT EXISTS idx_marks_student     ON marks(student_id);
CREATE INDEX IF NOT EXISTS idx_homeworks_school  ON homeworks(school_id);
CREATE INDEX IF NOT EXISTS idx_expenses_school   ON expenses(school_id);
CREATE INDEX IF NOT EXISTS idx_exams_school      ON exams(school_id);

-- ── Messaging (SMS Horizon RCS/SMS integration) ─────────────────────────────────
-- Existing-DB migration (safe to re-run):
--   ALTER TABLE schools ADD COLUMN IF NOT EXISTS messaging_config JSONB DEFAULT '{}';
ALTER TABLE schools ADD COLUMN IF NOT EXISTS messaging_config JSONB DEFAULT '{}';

-- Per-message delivery log (admin-only, per-school). One row per recipient attempt.
CREATE TABLE IF NOT EXISTS message_logs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id           TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  provider            TEXT NOT NULL DEFAULT 'smshorizon',
  event_type          TEXT,              -- feeReminder | feePaymentConfirmation | attendance | notice | test | ...
  template            TEXT,              -- approved provider template id/name actually used
  recipient           TEXT,              -- normalized mobile actually sent to
  recipient_name      TEXT,
  entity_id           TEXT,              -- e.g. student id / fee id the message is about
  reference_id        TEXT,              -- our ref echoed to provider (ref field)
  idempotency_key     TEXT,              -- schoolId:eventType:entityId:period — prevents duplicate automated sends
  status              TEXT NOT NULL DEFAULT 'queued', -- queued|accepted|sent|delivered|failed|fallback|skipped
  provider_message_id TEXT,
  error               TEXT,              -- safe error reason (never secrets)
  variables           JSONB DEFAULT '{}',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_message_logs_school ON message_logs(school_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_message_logs_status ON message_logs(school_id, status);
-- Idempotency: at most one row per non-null key → blocks duplicate automated sends.
CREATE UNIQUE INDEX IF NOT EXISTS uq_message_logs_idem
  ON message_logs(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Messaging audit trail (config changes, enable/disable, test, triggers, failures).
CREATE TABLE IF NOT EXISTS messaging_audit (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id    TEXT NOT NULL REFERENCES schools(school_id) ON DELETE CASCADE,
  actor        TEXT,               -- username / user id who performed the action
  action       TEXT NOT NULL,      -- config_saved | enabled | disabled | test_sent | auto_triggered | bulk_initiated | message_failed | retry
  reference_id TEXT,
  detail       JSONB DEFAULT '{}', -- NEVER contains apiKey or other secrets
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_messaging_audit_school ON messaging_audit(school_id, created_at DESC);
