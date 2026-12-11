const jwt = require('jsonwebtoken');
const db = require('../config/db');

const SECRET = () => process.env.JWT_SECRET || 'dev_secret_change_me';

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, SECRET(), { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
}

async function loadUser(token) {
  const payload = jwt.verify(token, SECRET());
  const [rows] = await db.query(
    'SELECT id, name, email, role, department, id_status, status FROM users WHERE id = ?',
    [payload.id]
  );
  return rows[0] || null;
}

function tokenFrom(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

// Requires a valid token from an active account.
async function requireAuth(req, res, next) {
  const token = tokenFrom(req);
  if (!token) return res.status(401).json({ error: 'Please log in first.' });
  try {
    const user = await loadUser(token);
    if (!user) return res.status(401).json({ error: 'Account not found.' });
    if (user.status === 'suspended') return res.status(403).json({ error: 'Your account is suspended. Contact the admin.' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  }
}

// Attaches req.user when a valid token is present, but never blocks.
async function optionalAuth(req, res, next) {
  const token = tokenFrom(req);
  if (token) {
    try {
      const user = await loadUser(token);
      if (user && user.status === 'active') req.user = user;
    } catch { /* guest */ }
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
  next();
}

function requireStudent(req, res, next) {
  if (!req.user || req.user.role !== 'student') return res.status(403).json({ error: 'This action is for student accounts.' });
  next();
}

module.exports = { signToken, loadUser, requireAuth, optionalAuth, requireAdmin, requireStudent };
