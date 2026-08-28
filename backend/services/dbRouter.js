const db = require('./db');

// Convert snake_case → camelCase and add _id alias for frontend compatibility
const toCamel = (str) => str.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

const normalize = (row) => {
  if (!row) return null;
  const out = {};
  for (const [key, val] of Object.entries(row)) {
    out[toCamel(key)] = val;
  }
  out._id = row.id;
  return out;
};

const normalizeAll = (rows) => (rows || []).map(normalize);

module.exports = { db, normalize, normalizeAll };
