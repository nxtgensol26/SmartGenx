const cron = require('node-cron');
const twilio = require('twilio');
const { db } = require('./dbRouter');
const { formatDate } = require('./dateFormat');

let twilioClient = null;

const getTwilioClient = () => {
  if (!twilioClient && process.env.TWILIO_SID && process.env.TWILIO_TOKEN) {
    twilioClient = twilio(process.env.TWILIO_SID, process.env.TWILIO_TOKEN);
  }
  return twilioClient;
};

const fillTemplate = (template, vars) =>
  (template || '').replace(/\{(\w+)\}/g, (_, key) => vars[key] || `{${key}}`);

const sendSMS = async (to, body) => {
  const client = getTwilioClient();
  if (!client) return { status: 'failed', error: 'Twilio not configured' };
  try {
    await client.messages.create({ body, from: process.env.TWILIO_PHONE, to });
    return { status: 'delivered' };
  } catch (err) { return { status: 'failed', error: err.message }; }
};

const sendWhatsApp = async (to, body) => {
  const client = getTwilioClient();
  if (!client) return { status: 'failed', error: 'Twilio not configured' };
  try {
    await client.messages.create({ body, from: `whatsapp:${process.env.TWILIO_WHATSAPP}`, to: `whatsapp:${to}` });
    return { status: 'delivered' };
  } catch (err) { return { status: 'failed', error: err.message }; }
};

const processReminder = async (schoolId, reminder) => {
  let pairs = [];

  if (reminder.target === 'all_defaulters') {
    const { rows: fees } = await db.query(
      `SELECT f.*, s.name as s_name, s.parent_phone as s_phone, s.parent_whats_app as s_wa
       FROM fees f LEFT JOIN students s ON s.id=f.student_id
       WHERE f.school_id=$1 AND f.status!='paid'`, [schoolId]
    );
    pairs = fees.filter(f => f.s_name).map(f => ({
      student: { id: f.student_id, name: f.s_name, parent_phone: f.s_phone, parent_whats_app: f.s_wa },
      fee: f,
    }));
  } else if (reminder.target === 'class') {
    const { rows: students } = await db.query(
      'SELECT * FROM students WHERE school_id=$1 AND class=$2', [schoolId, reminder.target_class]
    );
    for (const s of students) {
      const { rows: feeRows } = await db.query(
        "SELECT * FROM fees WHERE school_id=$1 AND student_id=$2 AND status!='paid' LIMIT 1", [schoolId, s.id]
      );
      if (feeRows[0]) pairs.push({ student: s, fee: feeRows[0] });
    }
  } else if (reminder.target === 'student' && reminder.target_student_id) {
    // FIX #10: add school_id to student query to prevent cross-school data access
    const { rows: sRows } = await db.query(
      'SELECT * FROM students WHERE id=$1 AND school_id=$2',
      [reminder.target_student_id, schoolId]
    );
    const { rows: fRows } = await db.query(
      "SELECT * FROM fees WHERE school_id=$1 AND student_id=$2 AND status!='paid' LIMIT 1",
      [schoolId, reminder.target_student_id]
    );
    if (sRows[0] && fRows[0]) pairs = [{ student: sRows[0], fee: fRows[0] }];
  }

  const logEntries = [];
  const messaging = require('./messaging');
  const schoolRows = await db.query('SELECT name FROM schools WHERE school_id=$1', [schoolId]).catch(() => ({ rows: [] }));
  const schoolName = schoolRows.rows[0]?.name || schoolId;
  for (const { student, fee } of pairs) {
    if (!student?.parent_phone) continue;
    const msg = fillTemplate(reminder.message_template || '', {
      studentName: student.name, amount: fee.total_due,
      dueDate: fee.due_date ? formatDate(fee.due_date) : 'N/A',
      schoolName: schoolId,
    });
    if (reminder.channels?.sms) {
      const r = await sendSMS(student.parent_phone, msg);
      logEntries.push({ sentAt: new Date().toISOString(), recipient: student.parent_phone, status: r.status, channel: 'sms' });
    }
    // SMS Horizon RCS/SMS uses the school's own approved feeReminder template.
    await messaging.sendSchoolMessage({
      schoolId, eventType: 'feeReminder',
      recipient: { mobile: student.parent_phone, name: student.name, entityId: student.id },
      variables: { student: student.name, amount: fee.balance ?? fee.total_due,
        dueDate: fee.due_date ? formatDate(fee.due_date) : 'N/A', school: schoolName },
      entityId: student.id,
      period: (reminder.id ? String(reminder.id) + ':' : '') + new Date().toISOString().slice(0, 10),
      referenceId: reminder.id || undefined,
    }).catch(() => {});
    if (reminder.channels?.whatsapp && student.parent_whats_app) {
      const r = await sendWhatsApp(student.parent_whats_app, msg);
      logEntries.push({ sentAt: new Date().toISOString(), recipient: student.parent_whats_app, status: r.status, channel: 'whatsapp' });
    }
  }

  const newLog = [...(reminder.log || []), ...logEntries];
  await db.query('UPDATE reminders SET last_run_at=$1, log=$2 WHERE id=$3',
    [new Date(), JSON.stringify(newLog), reminder.id]);
};

const runReminderScheduler = async () => {
  console.log('[Cron] Running reminder scheduler at', new Date().toISOString());
  try {
    const { rows: schools } = await db.query("SELECT school_id FROM schools WHERE is_active=true");
    for (const school of schools) {
      const { rows: reminders } = await db.query(
        "SELECT * FROM reminders WHERE school_id=$1 AND is_active=true AND type='scheduled'",
        [school.school_id]
      );
      for (const reminder of reminders) {
        await processReminder(school.school_id, reminder);
      }
    }
  } catch (err) { console.error('[Cron] Scheduler error:', err.message); }
};

const startScheduler = () => {
  cron.schedule('0 8 * * *', runReminderScheduler);
  console.log('[Cron] Reminder scheduler started — runs daily at 08:00');
};

module.exports = { startScheduler, sendSMS, sendWhatsApp, fillTemplate, processReminder };
