const router = require('express').Router();
const { db, normalize, normalizeAll } = require('../services/dbRouter');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { expenseRules, validId } = require('../middleware/validate');

router.get('/', authenticate, requireAdmin, async (req, res) => {
  try {
    const { month, year, category } = req.query;
    let q = 'SELECT * FROM expenses WHERE school_id=$1';
    const params = [req.user.schoolId]; let i = 2;
    if (category) { q += ` AND category=$${i++}`; params.push(category); }
    if (year && month) {
      const from = `${year}-${String(month).padStart(2,'0')}-01`;
      const to   = new Date(year, month, 0).toISOString().slice(0,10);
      q += ` AND date>=$${i++} AND date<=$${i++}`; params.push(from, to);
    } else if (year) {
      q += ` AND date>=$${i++} AND date<=$${i++}`; params.push(`${year}-01-01`, `${year}-12-31`);
    }
    q += ' ORDER BY date DESC';
    const { rows } = await db.query(q, params);
    res.json(normalizeAll(rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/monthly-summary', authenticate, requireAdmin, async (req, res) => {
  try {
    const now = new Date();
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({ year: d.getFullYear(), month: d.getMonth()+1, label: d.toLocaleString('en-IN',{month:'short'})+' '+d.getFullYear() });
    }
    const from = `${months[0].year}-${String(months[0].month).padStart(2,'0')}-01`;
    const { rows } = await db.query(
      'SELECT date, amount FROM expenses WHERE school_id=$1 AND date>=$2',
      [req.user.schoolId, from]
    );
    const summary = months.map(m => {
      const key = `${m.year}-${String(m.month).padStart(2,'0')}`;
      const total = rows
        .filter(e => String(e.date).startsWith(key))
        .reduce((s, e) => s + Number(e.amount||0), 0);
      return { label: m.label, month: m.month, year: m.year, total };
    });
    res.json(summary);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query('SELECT * FROM expenses WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(normalize(rows[0]));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireAdmin, ...expenseRules, async (req, res) => {
  try {
    const b = req.body;
    const { rows } = await db.query(
      'INSERT INTO expenses (school_id, date, category, description, amount, paid_by, notes) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [req.user.schoolId, b.date, b.category||'Other', b.description, Number(b.amount)||0, b.paidBy||b.paid_by||null, b.notes||null]
    );
    res.status(201).json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.put('/:id', authenticate, requireAdmin, ...expenseRules, async (req, res) => {
  try {
    const b = req.body;
    const { rows } = await db.query(
      'UPDATE expenses SET date=$1, category=$2, description=$3, amount=$4, paid_by=$5, notes=$6 WHERE id=$7 AND school_id=$8 RETURNING *',
      [b.date, b.category, b.description, Number(b.amount)||0, b.paidBy||b.paid_by||null, b.notes||null, req.params.id, req.user.schoolId]
    );
    res.json(normalize(rows[0]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM expenses WHERE id=$1 AND school_id=$2', [req.params.id, req.user.schoolId]);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
