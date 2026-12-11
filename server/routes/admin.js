const router = require('express').Router();
const db = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { abs } = require('../middleware/upload');
const { notify } = require('../utils/notify');
const { refreshOrderStatus } = require('./orders');
const { str, oneOf, id, fail } = require('../utils/http');

router.use(requireAuth, requireAdmin);

// GET /api/admin/stats
router.get('/stats', async (req, res) => {
  const [[users]] = await db.query("SELECT COUNT(*) AS total, SUM(id_status = 'pending') AS pending_ids, SUM(status = 'suspended') AS suspended FROM users WHERE role = 'student'");
  const [listingRows] = await db.query('SELECT status, COUNT(*) AS n FROM listings GROUP BY status');
  const [[orders]] = await db.query("SELECT COUNT(*) AS total, COALESCE(SUM(total),0) AS gmv, SUM(status = 'disputed') AS disputed FROM orders WHERE status <> 'cancelled'");
  const [[reports]] = await db.query("SELECT SUM(status = 'open') AS open FROM reports");
  const [[tutoring]] = await db.query("SELECT COUNT(*) AS slots, SUM(status = 'booked') AS booked FROM tutoring_slots WHERE start_time >= NOW() AND status <> 'cancelled'");
  const [daily] = await db.query(
    `SELECT DATE(created_at) AS day, COUNT(*) AS orders, SUM(total) AS gmv FROM orders
     WHERE created_at >= CURDATE() - INTERVAL 29 DAY GROUP BY day ORDER BY day`);
  const [byCategory] = await db.query("SELECT category, COUNT(*) AS n FROM listings WHERE status = 'approved' GROUP BY category");
  const listings = Object.fromEntries(listingRows.map((r) => [r.status, r.n]));
  res.json({ users, listings, orders, reports: { open: Number(reports.open || 0) }, tutoring, daily, by_category: byCategory });
});

// ------------------------------------------------------------ listings
router.get('/listings', async (req, res) => {
  const status = req.query.status || 'pending';
  const [rows] = await db.query(
    `SELECT l.id, l.title, l.description, l.course_code, l.category, l.item_condition, l.price, l.stock, l.status, l.admin_note,
       l.image_path, l.file_path IS NOT NULL AS has_file, l.page_count, l.created_at, u.id AS seller_id, u.name AS seller_name, u.id_status AS seller_id_status
     FROM listings l JOIN users u ON u.id = l.seller_id
     WHERE (? = 'all' OR l.status = ?) ORDER BY l.created_at DESC LIMIT 200`, [status, status]);
  res.json(rows);
});

router.put('/listings/:id', async (req, res) => {
  const listingId = id(req.params.id);
  const action = oneOf(req.body.action, ['approve', 'reject', 'flag'], 'Action');
  const note = str(req.body.note, { name: 'Note', max: 255, required: action !== 'approve' });
  const [[l]] = await db.query('SELECT * FROM listings WHERE id = ?', [listingId]);
  if (!l) fail(404, 'Listing not found.');
  const status = { approve: l.stock === 0 ? 'sold_out' : 'approved', reject: 'rejected', flag: 'flagged' }[action];
  await db.query('UPDATE listings SET status = ?, admin_note = ? WHERE id = ?', [status, note, listingId]);
  const msg = {
    approve: `Your listing "${l.title}" is approved and live.`,
    reject: `Your listing "${l.title}" was not approved: ${note}`,
    flag: `Your listing "${l.title}" was flagged and hidden: ${note}`,
  }[action];
  await notify(l.seller_id, 'listing', msg, action === 'approve' ? `/listing.html?id=${listingId}` : '/dashboard.html#listings');
  res.json({ ok: true, status });
});

// --------------------------------------------------------------- users
router.get('/users', async (req, res) => {
  const q = `%${req.query.q || ''}%`;
  const [rows] = await db.query(
    `SELECT u.id, u.name, u.email, u.student_id, u.department, u.role, u.id_status, u.status, u.created_at,
       (SELECT COUNT(*) FROM listings l WHERE l.seller_id = u.id AND l.status <> 'archived') AS listings,
       (SELECT COUNT(*) FROM orders o WHERE o.buyer_id = u.id) AS orders
     FROM users u WHERE u.name LIKE ? OR u.email LIKE ? OR u.student_id LIKE ? ORDER BY u.created_at DESC LIMIT 200`, [q, q, q]);
  res.json(rows);
});

router.put('/users/:id/status', async (req, res) => {
  const userId = id(req.params.id);
  const status = oneOf(req.body.status, ['active', 'suspended'], 'Status');
  if (userId === req.user.id) fail(400, 'You cannot suspend yourself.');
  const [[u]] = await db.query('SELECT role FROM users WHERE id = ?', [userId]);
  if (!u) fail(404, 'User not found.');
  if (u.role === 'admin') fail(400, 'Admin accounts cannot be suspended here.');
  await db.query('UPDATE users SET status = ? WHERE id = ?', [status, userId]);
  res.json({ ok: true });
});

// ------------------------------------------------- student ID verification
router.get('/verifications', async (req, res) => {
  const [rows] = await db.query(
    "SELECT id, name, email, student_id, department, id_status, created_at FROM users WHERE id_status = 'pending' AND id_card_path IS NOT NULL ORDER BY created_at");
  res.json(rows);
});

router.get('/users/:id/id-card', async (req, res) => {
  const [[u]] = await db.query('SELECT id_card_path FROM users WHERE id = ?', [id(req.params.id)]);
  if (!u || !u.id_card_path) fail(404, 'No ID card uploaded.');
  res.sendFile(abs(u.id_card_path));
});

router.put('/users/:id/verify', async (req, res) => {
  const userId = id(req.params.id);
  const decision = oneOf(req.body.decision, ['verified', 'rejected'], 'Decision');
  const note = str(req.body.note, { name: 'Note', max: 200, required: false });
  await db.query('UPDATE users SET id_status = ? WHERE id = ?', [decision, userId]);
  await notify(userId, 'verification',
    decision === 'verified' ? 'Your student ID is verified. You now have the verified badge.' : `Your student ID was not verified${note ? `: ${note}` : '.'} You can upload it again from your profile.`,
    '/dashboard.html#profile');
  res.json({ ok: true });
});

// ------------------------------------------------------ reports & disputes
router.get('/reports', async (req, res) => {
  const status = req.query.status || 'open';
  const [rows] = await db.query(
    `SELECT r.*, u.name AS reporter_name, a.name AS resolved_by_name,
       CASE r.target_type
         WHEN 'listing' THEN (SELECT title FROM listings WHERE id = r.target_id)
         WHEN 'user' THEN (SELECT name FROM users WHERE id = r.target_id)
         ELSE (SELECT title_snapshot FROM order_items WHERE id = r.target_id) END AS target_label,
       IF(r.target_type = 'order_item', (SELECT CONCAT(oi.status, '|', oi.price * oi.qty, '|', s.name, '|', oi.order_id)
          FROM order_items oi JOIN users s ON s.id = oi.seller_id WHERE oi.id = r.target_id), NULL) AS order_info
     FROM reports r JOIN users u ON u.id = r.reporter_id LEFT JOIN users a ON a.id = r.resolved_by
     WHERE (? = 'all' OR r.status = ?) ORDER BY r.created_at DESC LIMIT 200`, [status, status]);
  res.json(rows);
});

// PUT /api/admin/reports/:id  { status: resolved|dismissed, response, action?: refund|hide_listing|suspend_user }
router.put('/reports/:id', async (req, res) => {
  const reportId = id(req.params.id);
  const status = oneOf(req.body.status, ['resolved', 'dismissed'], 'Status');
  const response = str(req.body.response, { name: 'Response', min: 5, max: 500 });
  const action = req.body.action || 'none';
  oneOf(action, ['none', 'refund', 'hide_listing', 'suspend_user'], 'Action');
  const [[r]] = await db.query('SELECT * FROM reports WHERE id = ?', [reportId]);
  if (!r) fail(404, 'Report not found.');
  if (r.status !== 'open') fail(400, 'This report is already closed.');

  if (status === 'resolved' && action === 'refund') {
    if (r.target_type !== 'order_item') fail(400, 'Refunds apply to order disputes only.');
    const [[it]] = await db.query('SELECT * FROM order_items WHERE id = ?', [r.target_id]);
    await db.query("UPDATE order_items SET status = 'cancelled' WHERE id = ?", [it.id]);
    if (it.fulfillment === 'meetup') {
      await db.query("UPDATE listings SET stock = stock + ?, status = IF(status = 'sold_out', 'approved', status) WHERE id = ?", [it.qty, it.listing_id]);
    }
    await notify(it.seller_id, 'dispute', `Admin refunded the buyer for "${it.title_snapshot}" (mock refund).`, '/dashboard.html#reports');
  }
  if (status === 'resolved' && action === 'hide_listing') {
    if (r.target_type !== 'listing') fail(400, 'This action applies to listing reports.');
    const [[l]] = await db.query('SELECT seller_id, title FROM listings WHERE id = ?', [r.target_id]);
    await db.query("UPDATE listings SET status = 'flagged', admin_note = ? WHERE id = ?", [response.slice(0, 255), r.target_id]);
    await notify(l.seller_id, 'listing', `Your listing "${l.title}" was hidden after a report: ${response}`, '/dashboard.html#listings');
  }
  if (status === 'resolved' && action === 'suspend_user') {
    let target = r.target_id;
    if (r.target_type === 'listing') [[{ seller_id: target }]] = await db.query('SELECT seller_id FROM listings WHERE id = ?', [r.target_id]);
    if (r.target_type === 'order_item') [[{ seller_id: target }]] = await db.query('SELECT seller_id FROM order_items WHERE id = ?', [r.target_id]);
    await db.query("UPDATE users SET status = 'suspended' WHERE id = ? AND role = 'student'", [target]);
  }

  await db.query('UPDATE reports SET status = ?, admin_response = ?, resolved_by = ?, resolved_at = NOW() WHERE id = ?',
    [status, response, req.user.id, reportId]);
  if (r.target_type === 'order_item') {
    const [[it]] = await db.query('SELECT order_id FROM order_items WHERE id = ?', [r.target_id]);
    const [[{ open }]] = await db.query(
      `SELECT COUNT(*) AS open FROM reports rp JOIN order_items oi ON oi.id = rp.target_id
       WHERE rp.target_type = 'order_item' AND rp.status = 'open' AND oi.order_id = ?`, [it.order_id]);
    if (!open) {
      await db.query("UPDATE orders SET status = 'placed' WHERE id = ?", [it.order_id]);
      await refreshOrderStatus(it.order_id);
    }
  }
  await notify(r.reporter_id, 'report', `Your report was ${status}: ${response}`, '/dashboard.html#reports');
  res.json({ ok: true });
});

// -------------------------------------------------------------- orders
router.get('/orders', async (req, res) => {
  const [rows] = await db.query(
    `SELECT o.*, u.name AS buyer_name, (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS items
     FROM orders o JOIN users u ON u.id = o.buyer_id ORDER BY o.created_at DESC LIMIT 100`);
  res.json(rows);
});

// ------------------------------------------------------------- courses
router.post('/courses', async (req, res) => {
  const code = str(req.body.code, { name: 'Course code', min: 3, max: 20 }).toUpperCase();
  const title = str(req.body.title, { name: 'Course title', min: 3, max: 120 });
  const department = str(req.body.department, { name: 'Department', max: 10 }).toUpperCase();
  const [dupe] = await db.query('SELECT code FROM courses WHERE code = ?', [code]);
  if (dupe.length) fail(409, 'That course code already exists.');
  await db.query('INSERT INTO courses (code, title, department) VALUES (?, ?, ?)', [code, title, department]);
  res.status(201).json({ ok: true });
});

module.exports = router;
