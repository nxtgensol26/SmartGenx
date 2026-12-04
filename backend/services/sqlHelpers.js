/**
 * Dialect-agnostic SQL fragment builders.
 *
 * Postgres `col = ANY($n)` (array param) does NOT work on SQLite — and the
 * offline Admin server runs on SQLite — so teacher scoping must use expanded
 * `IN ($a,$b,...)` placeholders, which both dialects support.
 */

const placeholders = (n, start) =>
  Array.from({ length: n }, (_, k) => `$${start + k}`).join(',');

/** Build `($a,$b,...)` for an array, starting at param index `start`. */
function inClause(values, start) {
  return { sql: `(${placeholders(values.length, start)})`, next: start + values.length };
}

/**
 * Teacher class scope, robust to assigned classes being stored as either "9"
 * or "9-A" (admins enter both). Matches the row's `class` OR `class-section`.
 * Returns { clause, params, next } to splice into a WHERE.
 */
function classFilter(value, start) {
  return {
    clause: `(class=$${start} OR (COALESCE(class,'') || '-' || COALESCE(section,''))=$${start})`,
    params: [value],
    next: start + 1,
  };
}

function classScope(assignedClasses, start) {
  const n = assignedClasses.length;
  const p1 = placeholders(n, start);
  const p2 = placeholders(n, start + n);
  return {
    clause: `(class IN (${p1}) OR (COALESCE(class,'') || '-' || COALESCE(section,'')) IN (${p2}))`,
    params: [...assignedClasses, ...assignedClasses],
    next: start + 2 * n,
  };
}

/**
 * Server-side authorization checks for teacher WRITE requests (§8).
 * The client is never trusted: a teacher may only write to a class/section or
 * subject the Admin actually assigned to them. Matching mirrors classScope so a
 * teacher assigned "9" covers every section of 9, while "9-A" is section-exact.
 */
function isClassAssigned(assignedClasses, cls, section) {
  if (!Array.isArray(assignedClasses) || assignedClasses.length === 0) return false;
  const c  = String(cls ?? '').trim();
  if (!c) return false;
  const cs = `${c}-${String(section ?? '').trim()}`;
  const norm = assignedClasses.map((a) => String(a).trim());
  return norm.includes(c) || norm.includes(cs);
}

function isSubjectAssigned(assignedSubjects, subject) {
  if (!Array.isArray(assignedSubjects) || assignedSubjects.length === 0) return false;
  const s = String(subject ?? '').trim().toLowerCase();
  if (!s) return false;
  return assignedSubjects.map((x) => String(x).trim().toLowerCase()).includes(s);
}

module.exports = { inClause, classFilter, classScope, isClassAssigned, isSubjectAssigned };
