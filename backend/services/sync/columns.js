/**
 * Column registry — the single source of truth for how SQLite rows are coerced
 * back to the shapes the existing routes/frontend expect (Postgres returns
 * parsed JSON and real booleans; SQLite returns TEXT and 0/1).
 *
 * Also declares which tables participate in sync and their natural key.
 * Keep this in step with backend/db/schema.sqlite.sql.
 */

// JSONB-in-Postgres columns. The SQLite driver JSON.parse's these on read and
// JSON.stringify's objects/arrays on write.
const JSON_COLUMNS = {
  schools:          ['activities', 'twilio_config', 'messaging_config'],
  teachers:         ['assigned_classes', 'assigned_subjects', 'permissions', 'activity_log'],
  fees:             ['receipts'],
  homeworks:        ['submissions'],
  reminders:        ['schedule', 'channels', 'log'],
  messages:         ['recipients'],
  report_templates: ['header_fields', 'student_fields', 'subjects', 'custom_grades', 'signatures'],
  message_logs:     ['variables'],
  messaging_audit:  ['detail'],
};

// BOOLEAN-in-Postgres columns. SQLite stores 0/1; driver coerces to true/false.
const BOOL_COLUMNS = {
  schools:          ['is_active'],
  teachers:         ['is_active', 'account_locked'],
  students:         ['is_active'],
  marks:            ['is_locked'],
  announcements:    ['is_urgent'],
  reminders:        ['is_active'],
  report_templates: ['show_remarks'],
  devices:          ['revoked'],
  admins:           ['account_locked'],
  super_admins:     ['account_locked'],
  login_activity:   ['success'],
  notifications:    ['is_read'],
  parents:          ['is_active', 'account_locked'],
};

// Tables that replicate across tiers. Order matters for FK-safe apply (parents
// before children).
const SYNC_TABLES = [
  'schools', 'admins', 'teachers', 'students',
  'fees', 'attendances', 'marks', 'homeworks',
  'reminders', 'announcements', 'messages',
  'exams', 'exam_timetable', 'expenses', 'holidays',
  'report_templates',
];

// Tables that are local-only and never leave the device.
// message_logs / messaging_audit are per-tier operational records, not synced data.
const LOCAL_ONLY = ['outbox', 'sync_state', 'message_logs', 'messaging_audit'];

// Every syncable row carries these. The driver maintains them on write.
const SYNC_META = ['updated_at', 'rev', 'origin', 'deleted'];

const jsonColsFor = (table) => JSON_COLUMNS[table] || [];
const boolColsFor = (table) => BOOL_COLUMNS[table] || [];

module.exports = {
  JSON_COLUMNS, BOOL_COLUMNS, SYNC_TABLES, LOCAL_ONLY, SYNC_META,
  jsonColsFor, boolColsFor,
};
