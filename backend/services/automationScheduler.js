/**
 * In-app automations — runs inside the (embedded) server on the Admin's PC.
 *
 * Every minute, checks each active school's `schools.automations` config and
 * fires any job whose scheduled time has arrived (once per day per job):
 *
 *   feeReminders     {enabled, time}             — pending-fee summary to admin
 *                                                  + WhatsApp to each defaulter's parent
 *   attendanceAlerts {enabled, time}             — today's absentees to admin
 *                                                  + WhatsApp to absent students' parents
 *   examReminders    {enabled, time, daysBefore} — upcoming exams to everyone
 *   holidayNotices   {enabled, time}             — tomorrow's holiday to everyone
 *   autoReceipt      {enabled}                   — event-based (fees route), not scheduled here
 *
 * In-app notifications always work. WhatsApp/SMS additionally fire when the
 * school's Twilio settings (Settings → Twilio) or env vars are configured.
 * Last-run dates persist in automations._runs so restarts don't re-fire.
 */
const cron = require('node-cron');
const twilio = require('twilio');
const axios = require('axios');
const { db } = require('./dbRouter');
const { notify } = require('./notify');
const { formatDate } = require('./dateFormat');

// ── WhatsApp senders ──────────────────────────────────────────────────────────
// Two providers, picked per school from Settings → WhatsApp Configuration:
//   1. Meta WhatsApp Cloud API (direct, developers.facebook.com) — used when
//      Phone Number ID + Access Token are configured. Business-initiated
//      messages need a Meta-approved template; if a template name is set we
//      send the whole message as its single {{1}} body parameter, otherwise
//      plain text (delivers only inside a 24h customer-service window).
//   2. Twilio — fallback when only Twilio credentials exist (school config or env).

// Meta wants digits only with country code (no +). Bare 10-digit numbers are
// assumed to be Indian mobiles (this product's market) and get prefixed 91.
const waNumber = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
};

const sendViaMeta = async (cfg, to, body) => {
  const url = `https://graph.facebook.com/v21.0/${cfg.metaPhoneNumberId}/messages`;
  const payload = cfg.metaTemplateName
    ? {
        messaging_product: 'whatsapp', to: waNumber(to), type: 'template',
        template: {
          name: cfg.metaTemplateName,
          language: { code: cfg.metaTemplateLang || 'en' },
          components: [{ type: 'body', parameters: [{ type: 'text', text: body }] }],
        },
      }
    : { messaging_product: 'whatsapp', to: waNumber(to), type: 'text', text: { body } };
  await axios.post(url, payload, {
    headers: { Authorization: `Bearer ${cfg.metaAccessToken}` },
    timeout: 15000,
  });
};

const twilioClientFor = (cfg) => {
  const sid   = cfg?.sid   || process.env.TWILIO_SID;
  const token = cfg?.token || process.env.TWILIO_TOKEN;
  if (!sid || !token) return null;
  try { return twilio(sid, token); } catch { return null; }
};

const sendWhatsApp = async (school, to, body) => {
  if (!to) return false;
  const cfg = school.twilio_config || {};
  try {
    if (cfg.metaAccessToken && cfg.metaPhoneNumberId) {
      await sendViaMeta(cfg, to, body);
      return true;
    }
    const client = twilioClientFor(cfg);
    const from = cfg.whatsapp || process.env.TWILIO_WHATSAPP;
    if (!client || !from) return false;
    await client.messages.create({ body, from: `whatsapp:${from}`, to: `whatsapp:${to}` });
    return true;
  } catch (err) {
    const detail = err.response?.data?.error?.message || err.message;
    console.warn(`[Automation] WhatsApp to ${to} failed:`, detail);
    return false;
  }
};

const localDate = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const localTime = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
};
const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

// ── Jobs ──────────────────────────────────────────────────────────────────────

async function runFeeReminders(school) {
  const sid = school.school_id;
  const { rows } = await db.query(
    `SELECT f.balance, s.id AS student_id, s.name AS student_name, s.class,
            s.parent_whats_app AS wa, s.parent_phone AS phone
     FROM fees f JOIN students s ON s.id = f.student_id
     WHERE f.school_id=$1 AND f.status != 'paid' AND f.balance > 0`, [sid]
  );
  if (!rows.length) return;

  const total = rows.reduce((sum, r) => sum + Number(r.balance), 0);
  await notify(sid, 'fee', 'Fee Reminder (automated)',
    `${rows.length} student(s) have pending fees totalling ${rupees(total)}.`);

  const schoolName = school.name || 'your school';
  for (const r of rows) {
    if (!r.wa) continue;
    await sendWhatsApp(school, r.wa,
      `Dear Parent, this is a reminder from ${schoolName}: fees of ${rupees(r.balance)} ` +
      `for ${r.student_name} (Class ${r.class}) are pending. Kindly pay at the earliest. Thank you.`);
  }

  // SMS Horizon fee-reminder channel (parent SMS number). No-ops if the school
  // hasn't configured/enabled the gateway or mapped a feeReminder template.
  // Idempotent per student per day (period = today) so the job can't double-send.
  try {
    const messaging = require('./messaging');
    const today = localDate();
    const recipients = rows
      .filter(r => r.phone)
      .map(r => ({ mobile: r.phone, name: r.student_name, entityId: r.student_id,
        vars: { student: r.student_name, class: r.class, amount: Number(r.balance), school: schoolName } }));
    if (recipients.length) {
      await messaging.sendSchoolMessage({
        schoolId: sid, eventType: 'feeReminder', recipients,
        period: today, actor: 'automation',
      });
    }
  } catch (err) { console.warn('[Automation] SMS fee reminder failed:', err.message); }
}

async function runAttendanceAlerts(school) {
  const sid = school.school_id;
  const today = localDate();
  const { rows } = await db.query(
    `SELECT s.name AS student_name, s.class, s.parent_whats_app AS wa
     FROM attendances a JOIN students s ON s.id = a.student_id
     WHERE a.school_id=$1 AND a.date=$2 AND a.status='absent'`, [sid, today]
  );
  if (!rows.length) return;

  await notify(sid, 'attendance', 'Absence Alert (automated)',
    `${rows.length} student(s) marked absent today: ` +
    rows.slice(0, 10).map(r => `${r.student_name} (${r.class})`).join(', ') +
    (rows.length > 10 ? '…' : ''));

  const schoolName = school.name || 'your school';
  for (const r of rows) {
    if (!r.wa) continue;
    await sendWhatsApp(school, r.wa,
      `Dear Parent, ${r.student_name} (Class ${r.class}) was marked ABSENT today at ${schoolName}. ` +
      `Please contact the school if this is unexpected.`);
  }
}

async function runExamReminders(school, daysBefore) {
  const sid = school.school_id;
  const today = localDate();
  const until = new Date();
  until.setDate(until.getDate() + Number(daysBefore || 3));
  const endDate = localDate(until);
  const { rows } = await db.query(
    'SELECT name, exam_type, class, start_date FROM exams WHERE school_id=$1 AND start_date >= $2 AND start_date <= $3',
    [sid, today, endDate]
  );
  if (!rows.length) return;
  const lines = rows.map(e =>
    `${e.name}${e.class ? ` (Class ${e.class})` : ''} starts ${formatDate(e.start_date)}`);
  await notify(sid, 'exam', 'Upcoming Exams (automated)', lines.join(' • '), 'all');
  try {
    const messaging = require('./messaging');
    const recipients = [];
    for (const exam of rows) {
      const { rows: students } = await db.query(
        'SELECT id, name, parent_phone FROM students WHERE school_id=$1 AND is_active=true AND parent_phone IS NOT NULL' +
        (exam.class ? ' AND class=$2' : ''), exam.class ? [sid, exam.class] : [sid]
      );
      students.forEach(student => recipients.push({ mobile: student.parent_phone, name: student.name, entityId: student.id,
        vars: { student: student.name, exam: exam.name, examType: exam.exam_type || '', startDate: exam.start_date || '' } }));
    }
    if (recipients.length) await messaging.sendSchoolMessage({
      schoolId: sid, eventType: 'examReminder', recipients, period: today, actor: 'automation',
    });
  } catch (err) { console.warn('[Automation] SMS exam reminder failed:', err.message); }
}

async function runHolidayNotices(school) {
  const sid = school.school_id;
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const { rows } = await db.query(
    'SELECT name, type FROM holidays WHERE school_id=$1 AND date=$2', [sid, localDate(tomorrow)]
  );
  if (!rows.length) return;
  await notify(sid, 'holiday', 'Holiday Tomorrow (automated)',
    rows.map(h => `${h.name} (${h.type})`).join(', ') + ' — school will remain closed.', 'all');
}

// ── Engine ────────────────────────────────────────────────────────────────────

const JOBS = {
  feeReminders:     (school, cfg) => runFeeReminders(school),
  attendanceAlerts: (school, cfg) => runAttendanceAlerts(school),
  examReminders:    (school, cfg) => runExamReminders(school, Number(cfg.daysBefore) || 3),
  holidayNotices:   (school, cfg) => runHolidayNotices(school),
};

async function dispatchScheduledAnnouncements(school) {
  const sid = school.school_id;
  const { rows: due } = await db.query(
    `SELECT a.* FROM announcements a
     WHERE a.school_id=$1 AND a.scheduled_at IS NOT NULL AND a.scheduled_at <= $2
       AND a.audience IN ('all','class')
       AND NOT EXISTS (
         SELECT 1 FROM message_logs ml
         WHERE ml.school_id=a.school_id AND ml.reference_id=a.id AND ml.event_type='generalNotice'
       )
     ORDER BY a.scheduled_at ASC LIMIT 25`,
    [sid, new Date().toISOString()]
  );
  if (!due.length) return;
  const messaging = require('./messaging');
  for (const notice of due) {
    let q = 'SELECT id, name, class, parent_phone FROM students WHERE school_id=$1 AND is_active=true AND parent_phone IS NOT NULL';
    const params = [sid];
    if (notice.audience === 'class' && notice.target_class) { q += ' AND class=$2'; params.push(notice.target_class); }
    const { rows: students } = await db.query(q, params);
    const recipients = students.map(student => ({
      mobile: student.parent_phone, name: student.name, entityId: student.id,
      vars: { student: student.name, class: student.class || '', title: notice.title,
        notice: notice.title, message: notice.body || '' },
    }));
    if (recipients.length) await messaging.sendSchoolMessage({
      schoolId: sid, eventType: 'generalNotice', recipients,
      referenceId: notice.id, period: String(notice.id), actor: 'scheduled-announcement',
    });
  }
}

async function tick() {
  const now = localTime();
  const today = localDate();
  let schools;
  try {
    const { rows } = await db.query(
      "SELECT school_id, name, automations, twilio_config FROM schools WHERE is_active=true AND automations IS NOT NULL"
    );
    schools = rows;
  } catch (err) {
    console.error('[Automation] tick query failed:', err.message);
    return;
  }

  for (const school of schools) {
    try { await dispatchScheduledAnnouncements(school); }
    catch (err) { console.error('[Automation] scheduled announcement failed:', err.message); }
    const auto = school.automations || {};
    const runs = auto._runs || {};
    let fired = false;

    for (const [job, handler] of Object.entries(JOBS)) {
      const cfg = auto[job];
      if (!cfg || !cfg.enabled || !cfg.time) continue;
      if (cfg.time !== now || runs[job] === today) continue;
      try {
        await handler(school, cfg);
        console.log(`[Automation] ${job} ran for ${school.school_id} at ${now}`);
      } catch (err) {
        console.error(`[Automation] ${job} failed for ${school.school_id}:`, err.message);
      }
      runs[job] = today; // mark attempted either way — never spam on repeated errors
      fired = true;
    }

    if (fired) {
      try {
        await db.query('UPDATE schools SET automations=$1 WHERE school_id=$2',
          [JSON.stringify({ ...auto, _runs: runs }), school.school_id]);
      } catch (err) {
        console.error('[Automation] failed to persist run state:', err.message);
      }
    }
  }
}

function startAutomationScheduler() {
  cron.schedule('* * * * *', tick);
  console.log('[Automation] Scheduler started — checks every minute');
}

module.exports = { startAutomationScheduler, sendWhatsApp };
