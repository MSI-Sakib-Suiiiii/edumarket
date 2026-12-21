const router = require('express').Router();
const db = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { abs } = require('../middleware/upload');
const { notify } = require('../utils/notify');
const { refreshOrderStatus } = require('./orders');
const { str, oneOf, id, fail, pageParams, lastPage } = require('../utils/http');

router.use(requireAuth, requireAdmin);

// GET /api/admin/stats
router.get('/stats', async (req, res) => {
  const [[users]] = await db.query("SELECT COUNT(*) AS total, SUM(id_status = 'pending') AS pending_ids, SUM(seller_status = 'pending') AS pending_sellers, SUM(seller_status = 'approved') AS sellers, SUM(status = 'suspended') AS suspended FROM users WHERE role = 'student'");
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
  const { page: wanted, perPage } = pageParams(req.query, { perPage: 20, maxPerPage: 100 });
  const [[{ total }]] = await db.query("SELECT COUNT(*) AS total FROM listings WHERE (? = 'all' OR status = ?)", [status, status]);
  const pages = lastPage(total, perPage);
  const page = Math.min(wanted, pages);
  const [rows] = await db.query(
    `SELECT l.id, l.title, l.description, l.course_code, l.category, l.item_condition, l.price, l.stock, l.status, l.admin_note,
       l.image_path, l.file_path IS NOT NULL AS has_file, l.page_count, l.created_at, u.id AS seller_id, u.name AS seller_name, u.id_status AS seller_id_status,
       (SELECT COUNT(*) FROM file_reviews fr WHERE fr.listing_id = l.id) AS file_views,
       (SELECT fr.created_at FROM file_reviews fr WHERE fr.listing_id = l.id ORDER BY fr.id DESC LIMIT 1) AS last_viewed_at,
       (SELECT a.name FROM file_reviews fr JOIN users a ON a.id = fr.admin_id WHERE fr.listing_id = l.id ORDER BY fr.id DESC LIMIT 1) AS last_viewed_by
     FROM listings l JOIN users u ON u.id = l.seller_id
     WHERE (? = 'all' OR l.status = ?) ORDER BY l.created_at DESC, l.id DESC LIMIT ? OFFSET ?`, [status, status, perPage, (page - 1) * perPage]);
  res.json({ items: rows, total, page, pages, per_page: perPage });
});

// GET /api/admin/listings/:id/file  - open the uploaded PDF in the browser for review.
// Every view is logged and the seller is notified, as promised in the seller agreement.
router.get('/listings/:id/file', async (req, res) => {
  const listingId = id(req.params.id);
  const [[l]] = await db.query('SELECT id, title, file_path, seller_id, status FROM listings WHERE id = ?', [listingId]);
  if (!l || !l.file_path) fail(404, 'This listing has no file.');
  await db.query('INSERT INTO file_reviews (listing_id, admin_id) VALUES (?, ?)', [listingId, req.user.id]);
  await notify(l.seller_id, 'review', l.status === 'pending'
    ? `An admin is checking the file for "${l.title}". It will be approved soon if it follows the seller agreement.`
    : `An admin opened the file for "${l.title}" to check it against the seller agreement.`, '/dashboard.html#listings');
  res.set('Content-Disposition', 'inline; filename="review.pdf"');
  res.set('Cache-Control', 'no-store');
  res.sendFile(abs(l.file_path));
});

// GET /api/admin/listings/:id/file-log  - who opened this file and when
router.get('/listings/:id/file-log', async (req, res) => {
  const [rows] = await db.query(
    'SELECT fr.created_at, a.name AS admin_name FROM file_reviews fr JOIN users a ON a.id = fr.admin_id WHERE fr.listing_id = ? ORDER BY fr.id DESC LIMIT 100',
    [id(req.params.id)]);
  res.json(rows);
});

router.put('/listings/:id', async (req, res) => {
  const listingId = id(req.params.id);
  const action = oneOf(req.body.action, ['approve', 'reject', 'flag'], 'Action');
  const note = str(req.body.note, { name: 'Note', max: 255, required: action !== 'approve' });
  const [[l]] = await db.query('SELECT * FROM listings WHERE id = ?', [listingId]);
  if (!l) fail(404, 'Listing not found.');
  if (action === 'approve' && l.file_path) {
    // The seller agreement promises files are checked before approval: require a review of the current file.
    const [[seen]] = await db.query(
      'SELECT COUNT(*) AS n FROM file_reviews WHERE listing_id = ? AND created_at >= COALESCE(?, ?)', [listingId, l.file_updated_at, l.created_at]);
    if (!seen.n) fail(400, 'Open and check the PDF before approving this listing.');
  }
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
  const match = 'u.name LIKE ? OR u.email LIKE ? OR u.student_id LIKE ?';
  const { page: wanted, perPage } = pageParams(req.query, { perPage: 20, maxPerPage: 100 });
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM users u WHERE ${match}`, [q, q, q]);
  const pages = lastPage(total, perPage);
  const page = Math.min(wanted, pages);
  const [rows] = await db.query(
    `SELECT u.id, u.name, u.email, u.student_id, u.department, u.role, u.id_status, u.seller_status, u.status, u.created_at,
       (SELECT COUNT(*) FROM listings l WHERE l.seller_id = u.id AND l.status <> 'archived') AS listings,
       (SELECT COUNT(*) FROM orders o WHERE o.buyer_id = u.id) AS orders
     FROM users u WHERE ${match} ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?`, [q, q, q, perPage, (page - 1) * perPage]);
  res.json({ items: rows, total, page, pages, per_page: perPage });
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
    decision === 'verified' ? 'Your student ID is verified. You can now buy, sell and book tutors.' : `Your student ID was not verified${note ? `: ${note}` : '.'} You can upload it again from your profile.`,
    '/dashboard.html#profile');
  res.json({ ok: true });
});

// ------------------------------------------------------ seller agreements
const { VERSION: TERMS_VERSION, TERMS } = require('../utils/sellerTerms');

// GET /api/admin/seller-requests?status=pending|approved|rejected|revoked|all
router.get('/seller-requests', async (req, res) => {
  const status = req.query.status || 'pending';
  const [rows] = await db.query(
    `SELECT a.*, u.name, u.email, u.student_id, u.department, u.id_status, u.created_at AS joined_at, r.name AS reviewed_by_name
     FROM seller_applications a JOIN users u ON u.id = a.user_id LEFT JOIN users r ON r.id = a.reviewed_by
     WHERE (? = 'all' OR a.status = ?) ORDER BY a.created_at DESC LIMIT 200`, [status, status]);
  res.json({ terms_version: TERMS_VERSION, terms: TERMS, requests: rows });
});

// PUT /api/admin/seller-requests/:id  { decision: approved|rejected|revoked, note }
router.put('/seller-requests/:id', async (req, res) => {
  const appId = id(req.params.id);
  const decision = oneOf(req.body.decision, ['approved', 'rejected', 'revoked'], 'Decision');
  const note = str(req.body.note, { name: 'Note', max: 255, required: decision !== 'approved' });
  const [[a]] = await db.query('SELECT id, user_id, status FROM seller_applications WHERE id = ?', [appId]);
  if (!a) fail(404, 'Seller request not found.');
  if (decision === 'revoked' ? a.status !== 'approved' : a.status !== 'pending') {
    fail(400, decision === 'revoked' ? 'Only approved sellers can have their rights revoked.' : 'This request was already reviewed.');
  }
  await db.query('UPDATE seller_applications SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?', [decision, note, req.user.id, appId]);
  await db.query('UPDATE users SET seller_status = ? WHERE id = ?', [decision, a.user_id]);
  if (decision === 'revoked') {
    // Take their items off the market and cancel open tutoring slots.
    await db.query("UPDATE listings SET status = 'flagged', admin_note = 'Selling rights revoked by the admin.' WHERE seller_id = ? AND status IN ('approved','pending')", [a.user_id]);
    await db.query("UPDATE tutoring_slots SET status = 'cancelled' WHERE tutor_id = ? AND status = 'open'", [a.user_id]);
  }
  const message = {
    approved: 'Your seller request was approved. You can now list items and offer tutoring.',
    rejected: `Your seller request was not approved: ${note}`,
    revoked: `Your selling rights were removed: ${note}`,
  }[decision];
  await notify(a.user_id, 'seller', message, '/dashboard.html#seller');
  res.json({ ok: true });
});

// ------------------------------------------------------ reports & disputes
router.get('/reports', async (req, res) => {
  const status = req.query.status || 'open';
  const [rows] = await db.query(
    `SELECT r.*, u.name AS reporter_name, a.name AS resolved_by_name,
       (SELECT c.id FROM conversations c WHERE c.report_id = r.id) AS chat_id,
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

  // Post the decision in the group chat for this report (if there is one) and close it.
  const [[chat]] = await db.query('SELECT id FROM conversations WHERE report_id = ? AND closed_at IS NULL', [reportId]);
  if (chat) {
    const { systemNote, emitTo } = require('./chat');
    await systemNote(chat.id, `${req.user.name} (admin) ${status} this report: ${response}`);
    await db.query('UPDATE conversations SET closed_at = NOW() WHERE id = ?', [chat.id]);
    await systemNote(chat.id, 'This chat is now closed and read-only.');
    await emitTo(chat.id, 'chat:update', { conversationId: chat.id });
  }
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
