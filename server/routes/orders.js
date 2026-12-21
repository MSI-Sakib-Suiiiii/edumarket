const router = require('express').Router();
const crypto = require('crypto');
const db = require('../config/db');
const { requireAuth, requireStudent, requireVerified } = require('../middleware/auth');
const { notify } = require('../utils/notify');
const { streamInvoice } = require('../utils/pdf');
const { str, num, oneOf, id, fail, dateTime } = require('../utils/http');

const PAY_METHODS = ['bkash', 'nagad', 'card', 'cash'];

// POST /api/orders  - mock checkout for the whole cart
// body: { items: [{ listing_id, qty }], payment_method, payer_phone }
router.post('/', requireAuth, requireVerified, requireStudent, async (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) fail(400, 'Your cart is empty.');
  if (items.length > 20) fail(400, 'Too many items in one order.');
  const method = oneOf(req.body.payment_method, PAY_METHODS, 'Payment method');
  if (['bkash', 'nagad'].includes(method)) {
    const phone = str(req.body.payer_phone, { name: 'Wallet number', min: 11, max: 14 });
    if (!/^01\d{9}$/.test(phone.replace(/^\+?88/, ''))) fail(400, 'Enter an 11-digit wallet number starting with 01 (demo only).');
  }
  if (method === 'card') {
    const card = String(req.body.card_number || '').replace(/\s/g, '');
    if (!/^\d{16}$/.test(card)) fail(400, 'Enter any 16-digit demo card number.');
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const lines = [];
    for (const raw of items) {
      const listingId = id(raw.listing_id);
      const [[l]] = await conn.query('SELECT * FROM listings WHERE id = ? FOR UPDATE', [listingId]);
      if (!l || l.status !== 'approved') fail(400, `"${l ? l.title : 'An item'}" is no longer available.`);
      if (l.seller_id === req.user.id) fail(400, `"${l.title}" is your own listing.`);
      const digital = l.category === 'notes';
      const qty = digital ? 1 : num(raw.qty ?? 1, { name: 'Quantity', min: 1, max: 50, integer: true });
      if (digital) {
        const [owned] = await conn.query(
          `SELECT oi.id FROM order_items oi JOIN orders o ON o.id = oi.order_id
           WHERE oi.listing_id = ? AND o.buyer_id = ? AND oi.status = 'unlocked'`, [l.id, req.user.id]);
        if (owned.length) fail(400, `You already own "${l.title}". Download it from your dashboard.`);
      } else if (l.stock < qty) {
        fail(400, `Only ${l.stock} left of "${l.title}".`);
      }
      lines.push({ l, qty, digital });
    }

    const total = lines.reduce((s, x) => s + Number(x.l.price) * x.qty, 0);
    const ref = `EM-MOCK-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const [o] = await conn.query(
      'INSERT INTO orders (buyer_id, total, payment_method, payment_ref, status) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, total, method, ref, lines.every((x) => x.digital) ? 'completed' : 'placed']
    );
    for (const { l, qty, digital } of lines) {
      await conn.query(
        `INSERT INTO order_items (order_id, listing_id, seller_id, title_snapshot, price, qty, fulfillment, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [o.insertId, l.id, l.seller_id, l.title, l.price, qty, digital ? 'digital' : 'meetup', digital ? 'unlocked' : 'awaiting_meetup']
      );
      if (!digital) {
        await conn.query(
          "UPDATE listings SET stock = stock - ?, status = IF(stock <= 0, 'sold_out', status) WHERE id = ?", [qty, l.id]);
      }
    }
    await conn.commit();

    for (const { l, digital } of lines) {
      await notify(l.seller_id, 'sale',
        digital ? `${req.user.name} bought your notes "${l.title}".` : `New order: "${l.title}". Set a campus meetup for ${req.user.name}.`,
        '/dashboard.html#sales');
    }
    res.status(201).json({ order_id: o.insertId, total, payment_ref: ref });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

// GET /api/orders/mine  - buyer's orders with their items
router.get('/mine', requireAuth, async (req, res) => {
  const [orders] = await db.query('SELECT * FROM orders WHERE buyer_id = ? ORDER BY created_at DESC', [req.user.id]);
  if (!orders.length) return res.json([]);
  const [items] = await db.query(
    `SELECT oi.*, u.name AS seller_name, l.category, l.image_path, l.course_code,
       (SELECT r.rating FROM reviews r WHERE r.order_item_id = oi.id) AS my_rating,
       (SELECT rp.status FROM reports rp WHERE rp.target_type = 'order_item' AND rp.target_id = oi.id ORDER BY rp.id DESC LIMIT 1) AS dispute_status
     FROM order_items oi JOIN users u ON u.id = oi.seller_id JOIN listings l ON l.id = oi.listing_id
     WHERE oi.order_id IN (?) ORDER BY oi.id`, [orders.map((o) => o.id)]);
  orders.forEach((o) => { o.items = items.filter((i) => i.order_id === o.id); });
  res.json(orders);
});

// GET /api/orders/sales  - items other students bought from me
router.get('/sales', requireAuth, async (req, res) => {
  const [rows] = await db.query(
    `SELECT oi.*, o.created_at, o.payment_method, o.payment_ref, u.id AS buyer_id, u.name AS buyer_name, u.phone AS buyer_phone,
       (SELECT rp.status FROM reports rp WHERE rp.target_type = 'order_item' AND rp.target_id = oi.id ORDER BY rp.id DESC LIMIT 1) AS dispute_status
     FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN users u ON u.id = o.buyer_id
     WHERE oi.seller_id = ? ORDER BY o.created_at DESC`, [req.user.id]);
  res.json(rows);
});

// GET /api/orders/seller-stats  - data for the seller dashboard charts
router.get('/seller-stats', requireAuth, async (req, res) => {
  const uid = req.user.id;
  const [[totals]] = await db.query(
    `SELECT COALESCE(SUM(oi.price * oi.qty), 0) AS revenue, COUNT(*) AS items_sold,
       COUNT(DISTINCT o.buyer_id) AS buyers,
       SUM(oi.status = 'awaiting_meetup') AS pending_meetups
     FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.seller_id = ? AND oi.status <> 'cancelled'`, [uid]);
  const [[rating]] = await db.query(
    'SELECT ROUND(AVG(r.rating),2) AS avg_rating, COUNT(*) AS reviews FROM reviews r JOIN listings l ON l.id = r.listing_id WHERE l.seller_id = ?', [uid]);
  const [monthly] = await db.query(
    `SELECT DATE_FORMAT(o.created_at, '%Y-%m') AS month, SUM(oi.price * oi.qty) AS revenue, COUNT(*) AS items
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE oi.seller_id = ? AND oi.status <> 'cancelled' AND o.created_at >= DATE_FORMAT(NOW() - INTERVAL 5 MONTH, '%Y-%m-01')
     GROUP BY month ORDER BY month`, [uid]);
  const [byCategory] = await db.query(
    `SELECT l.category, SUM(oi.price * oi.qty) AS revenue, COUNT(*) AS items
     FROM order_items oi JOIN listings l ON l.id = oi.listing_id
     WHERE oi.seller_id = ? AND oi.status <> 'cancelled' GROUP BY l.category`, [uid]);
  const [top] = await db.query(
    `SELECT l.id, l.title, l.views, COUNT(oi.id) AS sold, COALESCE(SUM(oi.price * oi.qty),0) AS revenue
     FROM listings l LEFT JOIN order_items oi ON oi.listing_id = l.id AND oi.status <> 'cancelled'
     WHERE l.seller_id = ? AND l.status <> 'archived' GROUP BY l.id ORDER BY revenue DESC, l.views DESC LIMIT 5`, [uid]);
  const [[tutoring]] = await db.query(
    `SELECT COUNT(*) AS sessions, COALESCE(SUM(s.rate * TIMESTAMPDIFF(MINUTE, s.start_time, s.end_time) / 60), 0) AS earned,
       ROUND(AVG(b.tutor_rating), 2) AS avg_rating
     FROM tutoring_bookings b JOIN tutoring_slots s ON s.id = b.slot_id WHERE s.tutor_id = ? AND b.status = 'completed'`, [uid]);

  // Fill the last 6 months so the chart never has gaps.
  const months = [];
  const d = new Date();
  d.setDate(1);
  for (let i = 5; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    const key = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
    const row = monthly.find((x) => x.month === key);
    months.push({ month: key, revenue: row ? Number(row.revenue) : 0, items: row ? row.items : 0 });
  }
  res.json({ totals: { ...totals, ...rating }, monthly: months, by_category: byCategory, top, tutoring });
});

// GET /api/orders/:id/invoice  - PDF receipt
router.get('/:id/invoice', requireAuth, async (req, res) => {
  const orderId = id(req.params.id);
  const [[order]] = await db.query('SELECT * FROM orders WHERE id = ?', [orderId]);
  if (!order || (order.buyer_id !== req.user.id && req.user.role !== 'admin')) fail(404, 'Order not found.');
  const [items] = await db.query('SELECT * FROM order_items WHERE order_id = ?', [orderId]);
  const [[buyer]] = await db.query('SELECT name, email, student_id FROM users WHERE id = ?', [order.buyer_id]);
  streamInvoice(res, order, items, buyer);
});

async function loadItem(itemId) {
  const [[item]] = await db.query(
    'SELECT oi.*, o.buyer_id FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.id = ?', [itemId]);
  if (!item) fail(404, 'Order item not found.');
  return item;
}

async function refreshOrderStatus(orderId) {
  const [items] = await db.query('SELECT status FROM order_items WHERE order_id = ?', [orderId]);
  const [[o]] = await db.query('SELECT status FROM orders WHERE id = ?', [orderId]);
  if (o.status === 'disputed') return;
  const live = items.filter((i) => i.status !== 'cancelled');
  let status = 'placed';
  if (!live.length) status = 'cancelled';
  else if (live.every((i) => ['unlocked', 'meetup_confirmed'].includes(i.status))) status = 'completed';
  await db.query('UPDATE orders SET status = ? WHERE id = ?', [status, orderId]);
}

// PUT /api/orders/items/:id/meetup  - seller proposes where and when to meet
router.put('/items/:id/meetup', requireAuth, requireVerified, async (req, res) => {
  const item = await loadItem(id(req.params.id));
  if (item.seller_id !== req.user.id) fail(403, 'Only the seller can set the meetup.');
  if (item.status !== 'awaiting_meetup') fail(400, 'This item is not waiting for a meetup.');
  const location = str(req.body.location, { name: 'Meetup location', min: 3, max: 150 });
  const time = dateTime(req.body.time, 'Meetup time');
  await db.query('UPDATE order_items SET meetup_location = ?, meetup_time = ? WHERE id = ?', [location, time, item.id]);
  await notify(item.buyer_id, 'meetup', `${req.user.name} set a meetup for "${item.title_snapshot}": ${location}, ${time.slice(0, 16)}.`, '/dashboard.html#orders');
  res.json({ ok: true });
});

// PUT /api/orders/items/:id/confirm  - buyer confirms they received the item
router.put('/items/:id/confirm', requireAuth, requireVerified, async (req, res) => {
  const item = await loadItem(id(req.params.id));
  if (item.buyer_id !== req.user.id) fail(403, 'Only the buyer can confirm the meetup.');
  if (item.status !== 'awaiting_meetup') fail(400, 'This item is not waiting for a meetup.');
  if (!item.meetup_location) fail(400, 'The seller has not set a meetup yet.');
  await db.query("UPDATE order_items SET status = 'meetup_confirmed', confirmed_at = NOW() WHERE id = ?", [item.id]);
  await refreshOrderStatus(item.order_id);
  await notify(item.seller_id, 'meetup', `The buyer confirmed receiving "${item.title_snapshot}". Sale complete.`, '/dashboard.html#sales');
  res.json({ ok: true });
});

// PUT /api/orders/items/:id/cancel  - seller or buyer cancels a meetup item before it happens (mock refund)
router.put('/items/:id/cancel', requireAuth, requireVerified, async (req, res) => {
  const item = await loadItem(id(req.params.id));
  if (item.buyer_id !== req.user.id && item.seller_id !== req.user.id) fail(403, 'Not your order.');
  if (item.status !== 'awaiting_meetup') fail(400, 'Only items waiting for a meetup can be cancelled.');
  await db.query("UPDATE order_items SET status = 'cancelled' WHERE id = ?", [item.id]);
  await db.query("UPDATE listings SET stock = stock + ?, status = IF(status = 'sold_out', 'approved', status) WHERE id = ?", [item.qty, item.listing_id]);
  await refreshOrderStatus(item.order_id);
  const other = req.user.id === item.buyer_id ? item.seller_id : item.buyer_id;
  await notify(other, 'cancel', `"${item.title_snapshot}" was cancelled by ${req.user.name}. Any mock payment is refunded.`, '/dashboard.html');
  res.json({ ok: true });
});

// POST /api/orders/items/:id/review  - 1-5 stars after a verified purchase
router.post('/items/:id/review', requireAuth, requireVerified, async (req, res) => {
  const item = await loadItem(id(req.params.id));
  if (item.buyer_id !== req.user.id) fail(403, 'You can only review what you bought.');
  if (!['unlocked', 'meetup_confirmed'].includes(item.status)) fail(400, 'You can review once the item is delivered.');
  const rating = num(req.body.rating, { name: 'Rating', min: 1, max: 5, integer: true });
  const comment = str(req.body.comment, { name: 'Comment', max: 600, required: false });
  const [exists] = await db.query('SELECT id FROM reviews WHERE order_item_id = ?', [item.id]);
  if (exists.length) fail(400, 'You already reviewed this item.');
  await db.query('INSERT INTO reviews (listing_id, order_item_id, reviewer_id, rating, comment) VALUES (?, ?, ?, ?, ?)',
    [item.listing_id, item.id, req.user.id, rating, comment]);
  await notify(item.seller_id, 'review', `${req.user.name} left a ${rating}-star review on "${item.title_snapshot}".`, `/listing.html?id=${item.listing_id}#reviews`);
  res.status(201).json({ ok: true });
});

module.exports = router;
module.exports.refreshOrderStatus = refreshOrderStatus;
