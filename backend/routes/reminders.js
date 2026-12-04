const router = require('express').Router();
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { sendSMS, sendWhatsApp, fillTemplate } = require('../services/reminderScheduler');
const { formatDate } = require('../services/dateFormat');

router.get('/', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query('SELECT * FROM reminders WHERE school_id=$1 ORDER BY created_at DESC', [req.user.schoolId]);
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireAdmin, async (req, res) => {
  try {
    const b = req.body;
    const { rows } = await db.query(
      `INSERT INTO reminders (school_id, type, schedule, target, target_class, target_student_id,
        message_template, channels, scheduled_date, scheduled_time, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [req.user.schoolId, b.type, JSON.stringify(b.schedule||{}), b.target,
       b.targetClass||b.target_class||null, b.targetStudentId||b.target_student_id||null,
       b.messageTemplate||b.message_template,
       JSON.stringify(b.channels||{sms:false,whatsapp:false}),
       b.scheduledDate||null, b.scheduledTime||null,
       b.isActive !== undefined ? b.isActive : true]
    );
    res.status(201).json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.put('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const b = req.body;
    const { rows } = await db.query(
      `UPDATE reminders SET type=$1, schedule=$2, target=$3, target_class=$4, message_template=$5,
        channels=$6, is_active=$7, scheduled_date=$8, scheduled_time=$9
       WHERE id=$10 AND school_id=$11 RETURNING *`,
      [b.type, JSON.stringify(b.schedule), b.target, b.targetClass||b.target_class||null,
       b.messageTemplate||b.message_template, JSON.stringify(b.channels), b.isActive,
       b.scheduledDate||null, b.scheduledTime||null, req.params.id, req.user.schoolId]
    );
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM reminders WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/send', authenticate, requireAdmin, async (req, res) => {
  try {
    const { target, targetClass, targetStudentId, messageTemplate, channels, reminderId } = req.body;
    const schoolId = req.user.schoolId;
    let pairs = [];

    if (target === 'all_defaulters') {
      const { rows: fees } = await db.query(
        "SELECT f.*, s.* FROM fees f LEFT JOIN students s ON s.id=f.student_id WHERE f.school_id=$1 AND f.status!='paid'",
        [schoolId]
      );
      pairs = fees.filter(f => f.name).map(f => ({
        student: { id: f.student_id, name: f.name, parent_phone: f.parent_phone, parent_whats_app: f.parent_whats_app },
        fee: f,
      }));
    } else if (target === 'class') {
      const { rows: students } = await db.query('SELECT * FROM students WHERE school_id=$1 AND class=$2', [schoolId, targetClass]);
      for (const s of students) {
        const { rows: feeRows } = await db.query(
          "SELECT * FROM fees WHERE school_id=$1 AND student_id=$2 AND status!='paid' LIMIT 1",
          [schoolId, s.id]
        );
        if (feeRows[0]) pairs.push({ student: s, fee: feeRows[0] });
      }
    } else if (target === 'student') {
      const { rows: sRows } = await db.query('SELECT * FROM students WHERE id=$1 AND school_id=$2', [targetStudentId, schoolId]);
      const { rows: fRows } = await db.query(
        "SELECT * FROM fees WHERE school_id=$1 AND student_id=$2 AND status!='paid' LIMIT 1",
        [schoolId, targetStudentId]
      );
      if (sRows[0] && fRows[0]) pairs = [{ student: sRows[0], fee: fRows[0] }];
    }

    const logEntries = [];
    for (const { student, fee } of pairs) {
      if (!student.parent_phone) continue;
      const msg = fillTemplate(messageTemplate, {
        studentName: student.name,
        amount: fee.balance,
        dueDate: fee.due_date ? formatDate(fee.due_date) : 'N/A',
        schoolName: schoolId,
      });
      if (channels.sms) {
        const r = await sendSMS(student.parent_phone, msg);
        logEntries.push({ sentAt: new Date().toISOString(), recipient: student.parent_phone, channel: 'sms', status: r.status });
      }
      if (channels.whatsapp && student.parent_whats_app) {
        const r = await sendWhatsApp(student.parent_whats_app, msg);
        logEntries.push({ sentAt: new Date().toISOString(), recipient: student.parent_whats_app, channel: 'whatsapp', status: r.status });
      }
      // Also use the school's approved SMS Horizon fee-reminder template.
      try {
        const messaging = require('../services/messaging');
        await messaging.sendSchoolMessage({
          schoolId, eventType: 'feeReminder',
          recipient: { mobile: student.parent_phone, name: student.name, entityId: student.id },
          variables: { student: student.name, amount: fee.balance ?? fee.total_due,
            dueDate: fee.due_date ? formatDate(fee.due_date) : 'N/A', school: schoolId },
          entityId: student.id,
          period: (reminderId || 'manual') + ':' + new Date().toISOString().slice(0, 10),
          referenceId: reminderId || undefined,
          actor: req.user.username || req.user.id,
        });
      } catch (notifyError) { console.warn('[Fee Reminder] SMS Horizon failed:', notifyError.message); }
    }

    if (reminderId) {
      // school_id guard on both SELECT and UPDATE
      const { rows: rRows } = await db.query(
        'SELECT log FROM reminders WHERE id=$1 AND school_id=$2',
        [reminderId, schoolId]
      );
      if (rRows[0]) {
        const newLog = [...(rRows[0].log || []), ...logEntries];
        await db.query(
          'UPDATE reminders SET last_run_at=$1, log=$2 WHERE id=$3 AND school_id=$4',
          [new Date(), JSON.stringify(newLog), reminderId, schoolId]
        );
      }
    }
    res.json({ sent: logEntries.length, log: logEntries });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/retry-failed', authenticate, requireAdmin, async (req, res) => {
  try {
    const { reminderId } = req.body;
    const { rows } = await db.query('SELECT * FROM reminders WHERE id=$1 AND school_id=$2', [reminderId, req.user.schoolId]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    const failed = (rows[0].log || []).filter(l => l.status === 'failed');
    const retried = [];
    for (const entry of failed) {
      const r = entry.channel === 'sms'
        ? await sendSMS(entry.recipient, 'Retry: Fee reminder.')
        : await sendWhatsApp(entry.recipient, 'Retry: Fee reminder.');
      retried.push({ ...entry, status: r.status });
    }
    res.json({ retried: retried.length });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
