const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const db = require('../config/db');
const { signToken, requireAuth } = require('../middleware/auth');
const { upload, rel, removeFile } = require('../middleware/upload');
const { str, fail, oneOf } = require('../utils/http');

const DEPARTMENTS = ['CSE', 'EEE', 'BBA', 'MAT', 'PHY', 'ENG', 'TEX', 'ARCH', 'LAW', 'PHARM'];
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, skipSuccessfulRequests: true, message: { error: 'Too many attempts. Try again in a few minutes.' } });

const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, role: u.role, department: u.department,
  student_id: u.student_id, phone: u.phone, bio: u.bio, id_status: u.id_status, seller_status: u.seller_status, status: u.status, created_at: u.created_at,
});

router.get('/departments', (req, res) => res.json(DEPARTMENTS));

// POST /api/auth/register  (multipart: id_card image is required)
router.post('/register', loginLimiter, upload.single('id_card'), async (req, res) => {
  try {
    const name = str(req.body.name, { name: 'Name', min: 2, max: 100 });
    const email = str(req.body.email, { name: 'Email', max: 150 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
    const password = str(req.body.password, { name: 'Password', min: 6, max: 72 });
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) fail(400, 'Password needs at least one letter and one number.');
    const studentId = str(req.body.student_id, { name: 'Student ID', min: 5, max: 30 });
    const department = oneOf(req.body.department, DEPARTMENTS, 'Department');
    if (!req.file) fail(400, 'Upload a photo of your student ID card. An admin verifies it before you can buy or sell.');

    const [dupe] = await db.query('SELECT email, student_id FROM users WHERE email = ? OR student_id = ?', [email, studentId]);
    if (dupe.length) fail(409, dupe[0].email === email ? 'That email is already registered.' : 'That student ID is already registered.');

    const hash = await bcrypt.hash(password, 10);
    const idCard = rel(req.file);
    const [r] = await db.query(
      'INSERT INTO users (name, email, password_hash, student_id, department, id_card_path, id_status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [name, email, hash, studentId, department, idCard, 'pending']
    );
    const [rows] = await db.query('SELECT * FROM users WHERE id = ?', [r.insertId]);
    res.status(201).json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
  } catch (err) {
    if (req.file) removeFile(rel(req.file));
    throw err;
  }
});

// POST /api/auth/login
router.post('/login', loginLimiter, async (req, res) => {
  const email = str(req.body.email, { name: 'Email' }).toLowerCase();
  const password = str(req.body.password, { name: 'Password' });
  const [rows] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) fail(401, 'Wrong email or password.');
  if (user.status === 'suspended') fail(403, 'Your account is suspended. Contact the admin.');
  res.json({ token: signToken(user), user: publicUser(user) });
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
  const [rows] = await db.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
  res.json(publicUser(rows[0]));
});

// PUT /api/auth/me  (profile)
router.put('/me', requireAuth, async (req, res) => {
  const name = str(req.body.name, { name: 'Name', min: 2, max: 100 });
  const phone = str(req.body.phone, { name: 'Phone', max: 20, required: false });
  const bio = str(req.body.bio, { name: 'Bio', max: 300, required: false });
  await db.query('UPDATE users SET name = ?, phone = ?, bio = ? WHERE id = ?', [name, phone, bio, req.user.id]);
  const [rows] = await db.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
  res.json(publicUser(rows[0]));
});

// PUT /api/auth/password
router.put('/password', requireAuth, async (req, res) => {
  const current = str(req.body.current, { name: 'Current password' });
  const next = str(req.body.next, { name: 'New password', min: 6, max: 72 });
  const [rows] = await db.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!(await bcrypt.compare(current, rows[0].password_hash))) fail(400, 'Current password is wrong.');
  await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(next, 10), req.user.id]);
  res.json({ ok: true });
});

// POST /api/auth/id-card  (submit or resubmit student ID for verification)
router.post('/id-card', requireAuth, upload.single('id_card'), async (req, res) => {
  if (!req.file) fail(400, 'Choose an image of your student ID card.');
  const [rows] = await db.query('SELECT id_card_path, id_status FROM users WHERE id = ?', [req.user.id]);
  if (rows[0].id_status === 'verified') { removeFile(rel(req.file)); fail(400, 'Your ID is already verified.'); }
  removeFile(rows[0].id_card_path);
  await db.query("UPDATE users SET id_card_path = ?, id_status = 'pending' WHERE id = ?", [rel(req.file), req.user.id]);
  res.json({ ok: true, id_status: 'pending' });
});

module.exports = router;
