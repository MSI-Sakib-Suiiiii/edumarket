const router = require('express').Router();
const db = require('../config/db');
const { requireAuth, requireVerified } = require('../middleware/auth');
const { notify } = require('../utils/notify');
const { str, oneOf, id, fail } = require('../utils/http');

const REASONS = ['scam', 'wrong_item', 'not_delivered', 'poor_quality', 'copyright', 'abusive', 'other'];

router.use(requireAuth, requireVerified);

// POST /api/reports  { target_type, target_id, reason, details }
router.post('/', async (req, res) => {
  const type = oneOf(req.body.target_type, ['listing', 'user', 'order_item'], 'Report type');
  const targetId = id(req.body.target_id);
  const reason = oneOf(req.body.reason, REASONS, 'Reason');
  const details = str(req.body.details, { name: 'Details', min: 10, max: 1000 });

  let notifyUser = null;
  let label = '';
  if (type === 'listing') {
    const [[l]] = await db.query('SELECT seller_id, title FROM listings WHERE id = ?', [targetId]);
    if (!l) fail(404, 'Listing not found.');
    if (l.seller_id === req.user.id) fail(400, 'You cannot report your own listing.');
  } else if (type === 'user') {
    if (targetId === req.user.id) fail(400, 'You cannot report yourself.');
    const [[u]] = await db.query('SELECT id FROM users WHERE id = ?', [targetId]);
    if (!u) fail(404, 'User not found.');
  } else {
    // Order dispute: only the buyer or seller of that item can open one.
    const [[it]] = await db.query(
      'SELECT oi.*, o.buyer_id FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.id = ?', [targetId]);
    if (!it || (it.buyer_id !== req.user.id && it.seller_id !== req.user.id)) fail(404, 'Order item not found.');
    if (it.status === 'cancelled') fail(400, 'This item is already cancelled.');
    await db.query("UPDATE orders SET status = 'disputed' WHERE id = ?", [it.order_id]);
    notifyUser = req.user.id === it.buyer_id ? it.seller_id : it.buyer_id;
    label = it.title_snapshot;
  }
  const [open] = await db.query(
    "SELECT id FROM reports WHERE reporter_id = ? AND target_type = ? AND target_id = ? AND status = 'open'", [req.user.id, type, targetId]);
  if (open.length) fail(400, 'You already have an open report for this. The admin will get back to you.');

  const [r] = await db.query(
    'INSERT INTO reports (reporter_id, target_type, target_id, reason, details) VALUES (?, ?, ?, ?, ?)',
    [req.user.id, type, targetId, reason, details]);
  if (notifyUser) await notify(notifyUser, 'dispute', `A dispute was opened on "${label}". The admin will review it.`, '/dashboard.html#reports');
  const [admins] = await db.query("SELECT id FROM users WHERE role = 'admin'");
  for (const a of admins) await notify(a.id, 'report', `New ${type === 'order_item' ? 'order dispute' : `${type} report`} from ${req.user.name}.`, '/admin.html#reports');
  res.status(201).json({ id: r.insertId });
});

// GET /api/reports/mine  - reports and disputes I opened, or that involve my sales
router.get('/mine', async (req, res) => {
  const uid = req.user.id;
  const [rows] = await db.query(
    `SELECT r.*, u.name AS reporter_name,
       CASE r.target_type
         WHEN 'listing' THEN (SELECT title FROM listings WHERE id = r.target_id)
         WHEN 'user' THEN (SELECT name FROM users WHERE id = r.target_id)
         ELSE (SELECT title_snapshot FROM order_items WHERE id = r.target_id) END AS target_label
     FROM reports r JOIN users u ON u.id = r.reporter_id
     WHERE r.reporter_id = ?
        OR (r.target_type = 'order_item' AND r.target_id IN (SELECT id FROM order_items WHERE seller_id = ?))
     ORDER BY r.created_at DESC`, [uid, uid]);
  res.json(rows);
});

module.exports = router;
module.exports.REASONS = REASONS;
