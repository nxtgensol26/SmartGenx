const router = require('express').Router();
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireAdmin, requireCashier } = require('../middleware/auth');
const { buildSet } = require('../services/db');
const { sendWhatsApp } = require('../services/reminderScheduler');
const { formatDate } = require('../services/dateFormat');
const { notify } = require('../services/notify');
const messaging = require('../services/messaging');

// ── Dynamic payment-method fields (section 4) ───────────────────────────────
// Cash needs nothing extra; every other mode has mandatory method-specific
// fields that must be present before a payment can be saved.
const REQUIRED_PAYMENT_FIELDS = {
  upi:    ['transactionId'],
  card:   ['transactionId', 'bankName'],
  online: ['transactionId', 'bankName'], // legacy alias for "card" — same rule
  cheque: ['chequeNumber', 'bankName', 'branchName', 'chequeDate'],
  dd:     ['chequeNumber', 'bankName', 'branchName', 'chequeDate'], // same shape as cheque
};

function validatePaymentDetails(mode, details = {}) {
  const required = REQUIRED_PAYMENT_FIELDS[mode];
  if (!required) return null; // cash, or an unrecognized mode — nothing to enforce
  const missing = required.filter(f => !details[f] || !String(details[f]).trim());
  if (missing.length) {
    return `Missing required field(s) for ${mode.toUpperCase()} payment: ${missing.join(', ')}`;
  }
  return null;
}

// Best-effort "fee paid" confirmation to the parent's WhatsApp when a payment is
// recorded. Always logs the message to the `messages` table (audit trail); actually
// delivers via Twilio only when TWILIO_* env vars are configured. Never throws — a
// notification failure must never break the payment flow.
async function notifyFeePaid(schoolId, fee, amountPaid) {
  try {
    if (!fee || !fee.student_id) return;
    const { rows: sRows } = await db.query(
      'SELECT name, parent_phone, parent_whats_app FROM students WHERE id=$1 AND school_id=$2',
      [fee.student_id, schoolId]
    );
    const student = sRows[0];
    const phone = student?.parent_whats_app || student?.parent_phone;
    if (!student || !phone) return;

    const { rows: schRows } = await db.query('SELECT name FROM schools WHERE school_id=$1', [schoolId]);
    const schoolName = schRows[0]?.name || schoolId;
    const amt = Number(amountPaid ?? fee.total_paid ?? 0);
    const balance = Number(fee.balance ?? 0);
    const msg = `Dear Parent, we have received Rs.${amt.toLocaleString('en-IN')} towards ${student.name}'s school fees`
      + (balance <= 0 ? ' (fully paid).' : `. Outstanding balance: Rs.${balance.toLocaleString('en-IN')}.`)
      + ` Thank you. - ${schoolName}`;

    // Record the message regardless of delivery channel availability.
    await db.query(
      'INSERT INTO messages (school_id, message, channel, recipient_count, recipients) VALUES ($1,$2,$3,$4,$5)',
      [schoolId, msg, 'whatsapp', 1, JSON.stringify([phone])]
    );

    // Attempt actual delivery from the school's configured WhatsApp sender (no-op if Twilio not set up).
    if (student.parent_whats_app) await sendWhatsApp(student.parent_whats_app, msg);

    // SMS Horizon RCS/SMS fee-payment confirmation (separate channel, parent SMS
    // number). No-ops cleanly if the school hasn't configured/enabled the gateway
    // or mapped a feePaymentConfirmation template. Idempotent per receipt so a
    // retry/double-submit never double-sends. Never throws.
    const lastReceipt = (fee.receipts || []).slice(-1)[0] || {};
    await messaging.sendSchoolMessage({
      schoolId,
      eventType: 'feePaymentConfirmation',
      recipient: { mobile: student.parent_phone, name: student.name, entityId: fee.student_id },
      variables: {
        student: student.name,
        amount: amt,
        balance,
        receipt: lastReceipt.receiptNo || '',
        date: formatDate(lastReceipt.paidOn || new Date().toISOString()),
        school: schoolName,
      },
      entityId: fee.student_id,
      period: lastReceipt.receiptNo || `paid-${amt}`,   // idempotency scope
      referenceId: lastReceipt.receiptNo || undefined,
    }).catch(() => {});
  } catch (_) { /* best-effort — swallow */ }
}

router.get('/', authenticate, requireCashier, async (req, res) => {
  try {
    const { class: cls, status, term, studentId } = req.query;
    let q = 'SELECT * FROM fees WHERE school_id=$1';
    const params = [req.user.schoolId];
    let i = 2;
    if (cls)       { q += ` AND class=$${i++}`;      params.push(cls); }
    if (status)    { q += ` AND status=$${i++}`;     params.push(status); }
    if (term)      { q += ` AND term=$${i++}`;       params.push(term); }
    if (studentId) { q += ` AND student_id=$${i++}`; params.push(studentId); }
    q += ' ORDER BY created_at ASC';
    const { rows } = await db.query(q, params);
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/defaulters', authenticate, requireCashier, async (req, res) => {
  try {
    const { rows } = await db.query(
      "SELECT * FROM fees WHERE school_id=$1 AND status!='paid' ORDER BY balance DESC",
      [req.user.schoolId]
    );
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/:id', authenticate, requireCashier, async (req, res) => {
  try {
    const { rows } = await db.query('SELECT * FROM fees WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(normalize(rows[0]));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireCashier, async (req, res) => {
  try {
    const b = req.body;
    const paidAmt = Number(b.totalPaid ?? b.total_paid ?? 0);

    // The quick "Pay Fees" flow (Fees.jsx submitCollect) sends mode/paidDate/
    // remark/paymentDetails at the top level, not a `receipts` array — without
    // this, the chosen payment method and its details (transaction ID, cheque
    // number, etc.) were silently dropped instead of ever being persisted.
    let receipts = b.receipts || [];
    if (!receipts.length && paidAmt > 0 && b.mode) {
      const validationError = validatePaymentDetails(b.mode, b.paymentDetails);
      if (validationError) return res.status(400).json({ error: validationError });
      receipts = [{
        receiptNo: `RCP-${Date.now()}`,
        amount: paidAmt,
        paidOn: b.paidDate || new Date().toISOString(),
        mode: b.mode,
        remark: b.remark || '',
        paymentDetails: b.paymentDetails || {},
      }];
    }

    const { rows } = await db.query(
      `INSERT INTO fees
        (school_id, student_id, student_name, class, term, fee_type, total_due, total_paid,
         balance, due_date, status, concession, receipts, academic_year)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [req.user.schoolId, b.studentId||b.student_id||null, b.studentName||b.student_name,
       b.class, b.term, b.feeType||b.fee_type,
       b.totalDue||b.total_due||0, paidAmt, b.balance||0,
       b.dueDate||b.due_date||null, b.status||'unpaid', b.concession||0,
       JSON.stringify(receipts), b.academicYear||b.academic_year]
    );
    const created = rows[0];
    // Fire a fee-paid confirmation when this record actually carries a payment.
    if (Number(created.total_paid) > 0) {
      notifyFeePaid(req.user.schoolId, created, created.total_paid);
      notify(req.user.schoolId, 'fee', 'Fee Collected', `₹${Number(created.total_paid).toLocaleString('en-IN')} received from ${created.student_name || 'a student'}`);
    }
    res.status(201).json(normalize(created));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.put('/:id', authenticate, requireCashier, async (req, res) => {
  try {
    const b = req.body;
    const map = {
      studentName:'student_name', class:'class', term:'term', feeType:'fee_type',
      totalDue:'total_due', totalPaid:'total_paid', balance:'balance',
      dueDate:'due_date', status:'status', concession:'concession',
      receipts:'receipts', academicYear:'academic_year',
    };
    const updateData = {};
    for (const [camel, snake] of Object.entries(map)) {
      if (b[camel] !== undefined) updateData[snake] = camel === 'receipts' ? JSON.stringify(b[camel]) : b[camel];
      else if (b[snake] !== undefined) updateData[snake] = snake === 'receipts' ? JSON.stringify(b[snake]) : b[snake];
    }
    const built = buildSet(updateData);
    if (!built) return res.status(400).json({ error: 'Nothing to update' });
    const { rows } = await db.query(
      `UPDATE fees SET ${built.sets} WHERE id=$${built.next} AND school_id=$${built.next+1} RETURNING *`,
      [...built.vals, req.params.id, req.user.schoolId]
    );
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.post('/:id/receipt', authenticate, requireCashier, async (req, res) => {
  try {
    const { amount, mode, remark, paymentDetails } = req.body;
    const validationError = validatePaymentDetails(mode, paymentDetails);
    if (validationError) return res.status(400).json({ error: validationError });
    const { rows: feeRows } = await db.query('SELECT * FROM fees WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    if (!feeRows[0]) return res.status(404).json({ error: 'Not found' });
    const fee = feeRows[0];
    const receiptNo = `RCP-${Date.now()}`;
    const receipts = [...(fee.receipts || []), { receiptNo, amount: Number(amount), paidOn: new Date().toISOString(), mode, remark, paymentDetails: paymentDetails || {} }];
    const totalPaid = receipts.reduce((sum, r) => sum + Number(r.amount), 0);
    const balance = fee.total_due - fee.concession - totalPaid;
    const status = balance <= 0 ? 'paid' : totalPaid > 0 ? 'partial' : 'unpaid';
    // FIX #6: include school_id in WHERE for defence-in-depth
    const { rows } = await db.query(
      'UPDATE fees SET receipts=$1, total_paid=$2, balance=$3, status=$4 WHERE id=$5 AND school_id=$6 RETURNING *',
      [JSON.stringify(receipts), totalPaid, balance, status, req.params.id, req.user.schoolId]
    );
    const updated = rows[0];
    notifyFeePaid(req.user.schoolId, updated, Number(amount));
    notify(req.user.schoolId, 'fee', 'Fee Collected', `₹${Number(amount).toLocaleString('en-IN')} received from ${updated.student_name || 'a student'}`);
    autoSendReceipt(req.user.schoolId, updated, Number(amount), receiptNo, mode); // fire-and-forget
    res.json(normalize(updated));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// Automation: when Settings → Automations → "Auto WhatsApp receipt" is ON and
// Twilio is configured, every payment WhatsApps the receipt to the parent
// without the admin clicking anything. Best-effort — never blocks the payment.
async function autoSendReceipt(schoolId, fee, amount, receiptNo, mode) {
  try {
    const { rows: schoolRows } = await db.query(
      'SELECT school_id, name, automations, twilio_config FROM schools WHERE school_id=$1', [schoolId]);
    const school = schoolRows[0];
    if (!school?.automations?.autoReceipt?.enabled) return;
    const { rows: stuRows } = await db.query(
      'SELECT name, parent_whats_app FROM students WHERE id=$1 AND school_id=$2', [fee.student_id, schoolId]);
    const student = stuRows[0];
    if (!student?.parent_whats_app) return;
    const { sendWhatsApp } = require('../services/automationScheduler');
    await sendWhatsApp(school, student.parent_whats_app,
      `Payment received — ${school.name || 'School'}\n` +
      `Student: ${student.name}\nAmount: ₹${Number(amount).toLocaleString('en-IN')}\n` +
      `Mode: ${mode}\nReceipt No: ${receiptNo}\n` +
      `Balance: ₹${Number(fee.balance).toLocaleString('en-IN')}\nThank you!`);
  } catch (err) {
    console.warn('[Automation] auto receipt failed:', err.message);
  }
}

// POST /fees/:id/receipts/:receiptNo/reverse — undo one payment. Removes the
// receipt entry and recomputes total_paid/balance/status exactly the way
// POST /:id/receipt computes them going forward, so the two stay consistent.
router.post('/:id/receipts/:receiptNo/reverse', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows: feeRows } = await db.query('SELECT * FROM fees WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    if (!feeRows[0]) return res.status(404).json({ error: 'Not found' });
    const fee = feeRows[0];
    const receipts = fee.receipts || [];
    const idx = receipts.findIndex(r => r.receiptNo === req.params.receiptNo);
    if (idx === -1) return res.status(404).json({ error: 'Receipt not found' });
    const removed = receipts[idx];
    const remaining = receipts.filter((_, i) => i !== idx);
    const totalPaid = remaining.reduce((sum, r) => sum + Number(r.amount), 0);
    const balance = fee.total_due - fee.concession - totalPaid;
    const status = balance <= 0 ? 'paid' : totalPaid > 0 ? 'partial' : 'unpaid';
    const { rows } = await db.query(
      'UPDATE fees SET receipts=$1, total_paid=$2, balance=$3, status=$4 WHERE id=$5 AND school_id=$6 RETURNING *',
      [JSON.stringify(remaining), totalPaid, balance, status, req.params.id, req.user.schoolId]
    );
    const updated = rows[0];
    notify(req.user.schoolId, 'fee', 'Payment Reversed', `₹${Number(removed.amount).toLocaleString('en-IN')} payment reversed for ${updated.student_name || 'a student'}`);
    res.json(normalize(updated));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// POST /fees/:id/whatsapp-receipt — build the exact receipt text (section 6)
// and hand it to the school's configured automation webhook (e.g. an n8n
// workflow). This app never talks to a WhatsApp provider directly — the
// webhook's own automation is responsible for the actual send.
router.post('/:id/whatsapp-receipt', authenticate, requireCashier, async (req, res) => {
  try {
    const { rows: feeRows } = await db.query('SELECT * FROM fees WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    const fee = feeRows[0];
    if (!fee) return res.status(404).json({ error: 'Fee record not found' });

    const { rows: schoolRows } = await db.query('SELECT name, automation_webhook_url FROM schools WHERE school_id=$1', [req.user.schoolId]);
    const school = schoolRows[0];
    if (!school?.automation_webhook_url) {
      return res.status(400).json({ error: 'No automation webhook configured. Add your n8n webhook URL in School Settings first.' });
    }

    let student = null;
    if (fee.student_id) {
      // NOTE: pen_no is added to students in a later phase — once that lands,
      // add it to this SELECT so the receipt template's PEN line populates.
      const { rows: sRows } = await db.query(
        'SELECT name, admission_no, class, parent_phone, parent_whats_app FROM students WHERE id=$1', [fee.student_id]
      );
      student = normalize(sRows[0]);
    }

    const receipts = fee.receipts || [];
    const receipt = req.body.receiptNo
      ? receipts.find(r => r.receiptNo === req.body.receiptNo)
      : receipts[receipts.length - 1];

    const amount = Number(req.body.amount ?? receipt?.amount ?? fee.total_paid ?? 0);
    const mode = req.body.mode || receipt?.mode || 'cash';
    const paidOn = req.body.paidDate || receipt?.paidOn || fee.updated_at || new Date().toISOString();
    const receiptNo = receipt?.receiptNo || req.body.receiptNo || `RCP-${String(fee.id).slice(-6).toUpperCase()}`;
    const phone = req.body.phone || student?.parentWhatsApp || student?.parentPhone;

    if (!phone) return res.status(400).json({ error: 'No parent WhatsApp/phone number on file for this student' });

    const message = [
      'Fee Payment Receipt',
      '',
      `School: ${school.name}`,
      `Student: ${student?.name || fee.student_name || '—'}`,
      `Admission No: ${student?.admissionNo || '—'}`,
      `PEN No: ${student?.penNo || '—'}`,
      `Class: ${fee.class || student?.class || '—'}`,
      `Amount Paid: ₹${amount.toLocaleString('en-IN')}`,
      `Payment Method: ${mode.toUpperCase()}`,
      `Receipt No: ${receiptNo}`,
      `Date: ${formatDate(paidOn)}`,
      '',
      'Thank you for your payment.',
      '',
      'Generated by Smart GenX',
      'Powered By NxtGenSol',
    ].join('\n');

    const payload = {
      to: phone, message,
      schoolName: school.name,
      studentName: student?.name || fee.student_name,
      admissionNo: student?.admissionNo || null,
      penNo: student?.penNo || null,
      class: fee.class || student?.class,
      amount, paymentMethod: mode, receiptNo, date: paidOn,
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetch(school.automation_webhook_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!resp.ok) throw new Error(`Webhook responded with status ${resp.status}`);
    } catch (err) {
      clearTimeout(timeout);
      return res.status(502).json({ error: `Failed to reach automation webhook: ${err.message}` });
    }

    // Audit trail, consistent with the automatic fee-paid notification.
    await db.query(
      'INSERT INTO messages (school_id, message, channel, recipient_count, recipients) VALUES ($1,$2,$3,$4,$5)',
      [req.user.schoolId, message, 'whatsapp', 1, JSON.stringify([phone])]
    );

    res.json({ message: 'Receipt sent to automation webhook', to: phone });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM fees WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
