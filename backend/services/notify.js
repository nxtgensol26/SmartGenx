const { db } = require('./dbRouter');

// Best-effort notification creation (section 15) — never throws, so a
// notification failure can't break the action that triggered it.
async function notify(schoolId, type, title, body, targetRole = 'admin') {
  try {
    await db.query(
      'INSERT INTO notifications (school_id, type, title, body, target_role) VALUES ($1,$2,$3,$4,$5)',
      [schoolId, type, title, body || null, targetRole]
    );
  } catch (_) { /* best-effort */ }
}

module.exports = { notify };
