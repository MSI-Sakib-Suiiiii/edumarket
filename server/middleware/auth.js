const jwt = require('jsonwebtoken');
const db = require('../config/db');

const SECRET = () => process.env.JWT_SECRET || 'dev_secret_change_me';

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, SECRET(), { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
}

async function loadUser(token) {
  const payload = jwt.verify(token, SECRET());
  const [rows] = await db.query(
    'SELECT id, name, email, role, department, id_status, seller_status, status FROM users WHERE id = ?',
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

// Students must have their ID card verified by an admin before they can buy, sell, tutor or chat.
const NOT_VERIFIED = {
  unverified: 'Upload your student ID card from your dashboard. You can buy and sell once an admin verifies it.',
  pending: 'Your student ID is waiting for admin approval. You can buy and sell once it is verified.',
  rejected: 'Your student ID was not approved. Upload a clear photo again from your dashboard.',
};
function verifiedError(user) {
  if (!user || user.role === 'admin' || user.id_status === 'verified') return null;
  return NOT_VERIFIED[user.id_status] || NOT_VERIFIED.unverified;
}
function requireVerified(req, res, next) {
  const error = verifiedError(req.user);
  if (error) return res.status(403).json({ error, code: 'ID_NOT_VERIFIED' });
  next();
}

// Every student is a buyer. Listing items and offering tutoring need an approved seller agreement.
const SELLER_STATUS_ERROR = {
  pending: 'Your seller request is waiting for admin approval.',
  rejected: 'Your seller request was not approved. You can update it and apply again from your dashboard.',
  revoked: 'Your selling rights were removed by the admin.',
};
function requireSeller(req, res, next) {
  if (req.user?.seller_status === 'approved') return next();
  const error = SELLER_STATUS_ERROR[req.user?.seller_status] || 'Become a seller first: sign the seller agreement from your dashboard.';
  res.status(403).json({ error, code: 'NOT_A_SELLER' });
}

module.exports = { signToken, loadUser, requireAuth, optionalAuth, requireAdmin, requireStudent, requireVerified, verifiedError, requireSeller };
