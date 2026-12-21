// Becoming a seller: a verified student signs the seller agreement and an admin approves it.
const router = require('express').Router();
const db = require('../config/db');
const { requireAuth, requireStudent, requireVerified } = require('../middleware/auth');
const { notify } = require('../utils/notify');
const { str, fail } = require('../utils/http');
const { VERSION, TERMS, CAN_SELL, REVIEW_CONSENT } = require('../utils/sellerTerms');

// GET /api/seller/terms  - the agreement text (public, so anyone can read it before applying)
router.get('/terms', (req, res) => res.json({ version: VERSION, terms: TERMS, can_sell: CAN_SELL, review_consent: REVIEW_CONSENT }));

// GET /api/seller/application  - my seller status and latest application
router.get('/application', requireAuth, async (req, res) => {
  const [[application]] = await db.query(
    'SELECT id, signature_name, phone, sells, about, terms_version, review_consent, status, admin_note, created_at, reviewed_at FROM seller_applications WHERE user_id = ? ORDER BY id DESC LIMIT 1',
    [req.user.id]
  );
  res.json({ seller_status: req.user.seller_status, application: application || null });
});

// POST /api/seller/apply  { signature_name, phone, sells: [...], about, agree: true, review_consent: true }
router.post('/apply', requireAuth, requireStudent, requireVerified, async (req, res) => {
  if (req.user.seller_status === 'approved') fail(400, 'You are already a seller.');
  if (req.user.seller_status === 'pending') fail(400, 'Your seller request is already waiting for admin approval.');
  if (req.user.seller_status === 'revoked') fail(403, 'Your selling rights were removed by the admin. Contact the admin to discuss it.');
  if (req.body.agree !== true) fail(400, 'You need to accept the seller agreement.');
  if (req.body.review_consent !== true) fail(400, 'You need to give consent for admins to review your uploaded files.');

  const signature = str(req.body.signature_name, { name: 'Signature', min: 2, max: 100 });
  const norm = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  if (norm(signature) !== norm(req.user.name)) fail(400, `Type your full name exactly as on your account (${req.user.name}) to sign.`);
  const phone = str(req.body.phone, { name: 'Phone', min: 11, max: 20 });
  if (!/^\+?[0-9 -]{11,20}$/.test(phone)) fail(400, 'Enter a valid phone number.');
  const sells = Array.isArray(req.body.sells) ? [...new Set(req.body.sells)].filter((s) => CAN_SELL.includes(s)) : [];
  if (!sells.length) fail(400, 'Choose at least one thing you want to sell or offer.');
  const about = str(req.body.about, { name: 'About', max: 500, required: false }) || null;

  await db.query(
    'INSERT INTO seller_applications (user_id, signature_name, phone, sells, about, terms_version, review_consent) VALUES (?, ?, ?, ?, ?, ?, 1)',
    [req.user.id, signature, phone, sells.join(','), about, VERSION]
  );
  await db.query("UPDATE users SET seller_status = 'pending' WHERE id = ?", [req.user.id]);

  const [admins] = await db.query("SELECT id FROM users WHERE role = 'admin'");
  await Promise.all(admins.map((a) => notify(a.id, 'seller', `${req.user.name} signed the seller agreement and wants to start selling.`, '/admin.html#sellers')));
  res.status(201).json({ ok: true, seller_status: 'pending' });
});

module.exports = router;
