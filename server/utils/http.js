// Small helpers shared by the routes.
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fail = (status, message) => { throw new HttpError(status, message); };

// Validate and trim a string field.
function str(value, { name, min = 1, max = 255, required = true } = {}) {
  const v = typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
  if (!v) {
    if (required) fail(400, `${name} is required.`);
    return null;
  }
  if (v.length < min) fail(400, `${name} must be at least ${min} characters.`);
  if (v.length > max) fail(400, `${name} must be at most ${max} characters.`);
  return v;
}

function num(value, { name, min = 0, max = 1e7, integer = false } = {}) {
  const n = Number(value);
  if (value === '' || value == null || Number.isNaN(n)) fail(400, `${name} must be a number.`);
  if (integer && !Number.isInteger(n)) fail(400, `${name} must be a whole number.`);
  if (n < min || n > max) fail(400, `${name} must be between ${min} and ${max}.`);
  return n;
}

function oneOf(value, list, name) {
  if (!list.includes(value)) fail(400, `${name} must be one of: ${list.join(', ')}.`);
  return value;
}

// Read ?page= and ?per_page= and work out the SQL offset. Pages count from 1.
function pageParams(query, { perPage = 12, maxPerPage = 48 } = {}) {
  const size = Math.min(Math.max(parseInt(query.per_page, 10) || perPage, 1), maxPerPage);
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  return { page, perPage: size };
}
// Number of the last page for a total (always at least 1).
const lastPage = (total, perPage) => Math.max(1, Math.ceil(total / perPage));

const id = (value) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) fail(400, 'Invalid id.');
  return n;
};

// "2026-12-15T15:00" or "2026-12-15 15:00:00" -> "2026-12-15 15:00:00"
function dateTime(value, name) {
  const m = typeof value === 'string' && value.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?$/);
  if (!m) fail(400, `${name} must be a valid date and time.`);
  return `${m[1]} ${m[2]}${m[3] || ':00'}`;
}

module.exports = { HttpError, fail, str, num, oneOf, id, dateTime, pageParams, lastPage };
