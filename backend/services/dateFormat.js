// Backend counterpart to src/utils/date.js — dd/mm/yyyy for anything shown to
// a user (WhatsApp receipts, PDF reports, reminder messages), independent of
// the server process's own locale/timezone defaults.
function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '—';
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${formatDate(d)}, ${hh}:${min}`;
}

module.exports = { formatDate, formatDateTime };
