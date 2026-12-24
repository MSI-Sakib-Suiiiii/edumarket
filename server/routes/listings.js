const router = require('express').Router();
const db = require('../config/db');
const { requireAuth, optionalAuth, requireStudent, requireVerified, requireSeller } = require('../middleware/auth');
const { upload, rel, isRealPdf, removeFile } = require('../middleware/upload');
const storage = require('../utils/storage');
const { countPages, buildPreview } = require('../utils/pdf');
const { notify } = require('../utils/notify');
const { str, num, oneOf, id, fail, pageParams, lastPage } = require('../utils/http');

const CATEGORIES = ['notes', 'textbook', 'hardware'];
const CONDITIONS = ['new', 'like_new', 'good', 'fair'];

// Columns every listing card needs.
const CARD_SELECT = `
  SELECT l.id, l.title, l.course_code, c.title AS course_title, c.department, l.category, l.item_condition,
         l.price, l.stock, l.image_path, l.page_count, l.status, l.views, l.created_at,
         u.id AS seller_id, u.name AS seller_name, u.id_status AS seller_id_status,
         (SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.listing_id = l.id) AS rating,
         (SELECT COUNT(*) FROM reviews r WHERE r.listing_id = l.id) AS review_count,
         (SELECT ROUND(AVG(r2.rating), 1) FROM reviews r2 JOIN listings l2 ON l2.id = r2.listing_id WHERE l2.seller_id = u.id) AS seller_rating
  FROM listings l
  JOIN users u ON u.id = l.seller_id
  JOIN courses c ON c.code = l.course_code`;

async function attachWishlist(rows, user) {
  if (!user || !rows.length) return rows;
  const [w] = await db.query('SELECT listing_id FROM wishlist WHERE user_id = ? AND listing_id IN (?)', [user.id, rows.map((r) => r.id)]);
  const set = new Set(w.map((x) => x.listing_id));
  rows.forEach((r) => { r.wishlisted = set.has(r.id); });
  return rows;
}

// GET /api/listings  - public catalog with filters.
// With ?page=N it returns one page: { items, total, page, pages, per_page }. Without it, a plain array (up to ?limit).
router.get('/', optionalAuth, async (req, res) => {
  const where = ["l.status = 'approved'", "u.status = 'active'"];
  const params = [];
  const { q, course, dept, category, min, max, rating, seller, sort } = req.query;
  if (q) {
    where.push('(l.title LIKE ? OR l.description LIKE ? OR l.course_code LIKE ? OR c.title LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (course) { where.push('l.course_code = ?'); params.push(course); }
  if (dept) { where.push('c.department = ?'); params.push(dept); }
  if (category && CATEGORIES.includes(category)) { where.push('l.category = ?'); params.push(category); }
  if (min) { where.push('l.price >= ?'); params.push(Number(min)); }
  if (max) { where.push('l.price <= ?'); params.push(Number(max)); }
  if (seller) { where.push('l.seller_id = ?'); params.push(Number(seller)); }
  const having = rating ? `HAVING COALESCE(seller_rating, 0) >= ${Number(rating) || 0}` : '';
  const order = {
    price_asc: 'l.price ASC', price_desc: 'l.price DESC', popular: 'l.views DESC', rating: 'rating DESC',
  }[sort] || 'l.created_at DESC';
  const base = `${CARD_SELECT} WHERE ${where.join(' AND ')} ${having}`;
  const orderBy = `ORDER BY ${order}, l.id DESC`; // id as a tie-breaker keeps pages stable

  if (req.query.page !== undefined) {
    const { page: wanted, perPage } = pageParams(req.query, { perPage: 12 });
    const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM (${base}) AS matches`, params);
    const pages = lastPage(total, perPage);
    const page = Math.min(wanted, pages);
    const [rows] = await db.query(`${base} ${orderBy} LIMIT ? OFFSET ?`, [...params, perPage, (page - 1) * perPage]);
    return res.json({ items: await attachWishlist(rows, req.user), total, page, pages, per_page: perPage });
  }
  const limit = Math.min(Number(req.query.limit) || 60, 100);
  const [rows] = await db.query(`${base} ${orderBy} LIMIT ${limit}`, params);
  res.json(await attachWishlist(rows, req.user));
});

// GET /api/listings/mine  - seller's own listings in every status
router.get('/mine', requireAuth, async (req, res) => {
  const [rows] = await db.query(
    `${CARD_SELECT.replace('FROM listings l', ', l.admin_note, l.description, (SELECT COALESCE(SUM(oi.qty),0) FROM order_items oi WHERE oi.listing_id = l.id AND oi.status <> \'cancelled\') AS sold FROM listings l')}
     WHERE l.seller_id = ? AND l.status <> 'archived' ORDER BY l.created_at DESC`,
    [req.user.id]
  );
  res.json(rows);
});

// GET /api/listings/:id  - full detail page data
router.get('/:id', optionalAuth, async (req, res) => {
  const listingId = id(req.params.id);
  const [rows] = await db.query(`${CARD_SELECT.replace('SELECT l.id,', 'SELECT l.description, l.admin_note, l.file_path IS NOT NULL AS has_file, l.id,')} WHERE l.id = ?`, [listingId]);
  const listing = rows[0];
  if (!listing) fail(404, 'Listing not found.');
  const isOwner = req.user && req.user.id === listing.seller_id;
  const isAdmin = req.user && req.user.role === 'admin';
  if (!['approved', 'sold_out'].includes(listing.status) && !isOwner && !isAdmin) fail(404, 'Listing not found.');
  if (!isOwner) db.query('UPDATE listings SET views = views + 1 WHERE id = ?', [listingId]);

  const [[seller]] = await db.query(
    `SELECT u.id, u.name, u.department, u.id_status, u.bio, u.created_at,
       (SELECT COUNT(*) FROM order_items oi WHERE oi.seller_id = u.id AND oi.status <> 'cancelled') AS sales,
       (SELECT COUNT(*) FROM listings x WHERE x.seller_id = u.id AND x.status = 'approved') AS active_listings
     FROM users u WHERE u.id = ?`, [listing.seller_id]);
  const [questions] = await db.query(
    `SELECT i.id, i.question, i.answer, i.answered_at, i.created_at, u.name AS asker
     FROM inquiries i JOIN users u ON u.id = i.user_id WHERE i.listing_id = ? ORDER BY i.created_at DESC`, [listingId]);
  const [reviews] = await db.query(
    `SELECT r.rating, r.comment, r.created_at, u.name AS reviewer
     FROM reviews r JOIN users u ON u.id = r.reviewer_id WHERE r.listing_id = ? ORDER BY r.created_at DESC`, [listingId]);

  let purchased = false;
  if (req.user) {
    const [p] = await db.query(
      `SELECT oi.id FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE oi.listing_id = ? AND o.buyer_id = ? AND oi.status IN ('unlocked','meetup_confirmed','awaiting_meetup') LIMIT 1`,
      [listingId, req.user.id]);
    purchased = p.length > 0;
  }
  await attachWishlist([listing], req.user);
  res.json({ ...listing, seller, questions, reviews, purchased, is_owner: !!isOwner });
});

// GET /api/listings/:id/recommendations  - "students who bought this also bought"
router.get('/:id/recommendations', optionalAuth, async (req, res) => {
  const listingId = id(req.params.id);
  const [[base]] = await db.query('SELECT l.course_code, c.department FROM listings l JOIN courses c ON c.code = l.course_code WHERE l.id = ?', [listingId]);
  if (!base) return res.json({ also_bought: [], same_course: [] });

  const [alsoBought] = await db.query(
    `${CARD_SELECT}
     WHERE l.status = 'approved' AND l.id <> ? AND l.id IN (
       SELECT oi2.listing_id FROM order_items oi1
       JOIN orders o1 ON o1.id = oi1.order_id
       JOIN orders o2 ON o2.buyer_id = o1.buyer_id
       JOIN order_items oi2 ON oi2.order_id = o2.id
       WHERE oi1.listing_id = ? AND oi2.listing_id <> ?)
     LIMIT 4`, [listingId, listingId, listingId]);
  const exclude = [listingId, ...alsoBought.map((r) => r.id)];
  const [sameCourse] = await db.query(
    `${CARD_SELECT} WHERE l.status = 'approved' AND l.id NOT IN (?) AND (l.course_code = ? OR c.department = ?)
     ORDER BY (l.course_code = ?) DESC, l.views DESC LIMIT 4`,
    [exclude, base.course_code, base.department, base.course_code]);
  res.json({
    course_code: base.course_code,
    also_bought: await attachWishlist(alsoBought, req.user),
    same_course: await attachWishlist(sameCourse, req.user),
  });
});

function readListingBody(body, isNotes) {
  const data = {
    title: str(body.title, { name: 'Title', min: 4, max: 150 }),
    description: str(body.description, { name: 'Description', min: 15, max: 3000 }),
    course_code: str(body.course_code, { name: 'Course' }),
    price: num(body.price, { name: 'Price', min: 10, max: 100000 }),
  };
  if (isNotes) {
    data.item_condition = null;
    data.stock = null;
  } else {
    data.item_condition = oneOf(body.item_condition, CONDITIONS, 'Condition');
    data.stock = num(body.stock ?? 1, { name: 'Quantity', min: 1, max: 50, integer: true });
  }
  return data;
}

const listingUpload = upload.fields([{ name: 'image', maxCount: 1 }, { name: 'file', maxCount: 1 }]);

function cleanupUploads(req) {
  for (const f of Object.values(req.files || {}).flat()) removeFile(rel(f));
}

// POST /api/listings  - create (goes to the admin approval queue)
router.post('/', requireAuth, requireVerified, requireStudent, requireSeller, listingUpload, async (req, res) => {
  try {
    const category = oneOf(req.body.category, CATEGORIES, 'Category');
    const isNotes = category === 'notes';
    const data = readListingBody(req.body, isNotes);
    const [course] = await db.query('SELECT code FROM courses WHERE code = ?', [data.course_code]);
    if (!course.length) fail(400, 'Pick a course from the list.');

    const image = req.files?.image?.[0];
    const file = req.files?.file?.[0];
    let pageCount = null;
    if (isNotes) {
      if (!file) fail(400, 'Digital notes need a PDF file.');
      if (!isRealPdf(file)) fail(400, 'That file is not a valid PDF.');
      pageCount = await countPages(file.buffer);
    } else if (file) {
      removeFile(rel(file));
    }

    const [r] = await db.query(
      `INSERT INTO listings (seller_id, course_code, title, description, category, item_condition, price, stock, image_path, file_path, page_count, file_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, IF(? IS NULL, NULL, NOW()))`,
      [req.user.id, data.course_code, data.title, data.description, category, data.item_condition, data.price, data.stock,
        image ? rel(image) : null, isNotes ? rel(file) : null, pageCount, isNotes ? rel(file) : null]
    );
    res.status(201).json({ id: r.insertId, status: 'pending' });
  } catch (err) {
    cleanupUploads(req);
    throw err;
  }
});

// PUT /api/listings/:id  - edit own listing
router.put('/:id', requireAuth, requireVerified, listingUpload, async (req, res) => {
  try {
    const listingId = id(req.params.id);
    const [[old]] = await db.query('SELECT * FROM listings WHERE id = ?', [listingId]);
    if (!old || old.seller_id !== req.user.id) fail(404, 'Listing not found.');
    if (old.status === 'archived') fail(400, 'This listing was removed.');
    const isNotes = old.category === 'notes';
    const data = readListingBody(req.body, isNotes);

    const image = req.files?.image?.[0];
    const file = req.files?.file?.[0];
    let filePath = old.file_path;
    let pageCount = old.page_count;
    if (file) {
      if (!isNotes) { removeFile(rel(file)); } else {
        if (!isRealPdf(file)) fail(400, 'That file is not a valid PDF.');
        filePath = rel(file);
        pageCount = await countPages(file.buffer);
      }
    }

    // Changing what the listing says sends it back to the approval queue.
    const contentChanged = data.title !== old.title || data.description !== old.description ||
      data.course_code !== old.course_code || !!image || (file && isNotes);
    let status = old.status;
    if (contentChanged || ['rejected', 'flagged'].includes(old.status)) status = 'pending';
    if (status === 'sold_out' && data.stock > 0) status = 'approved';

    await db.query(
      `UPDATE listings SET title=?, description=?, course_code=?, price=?, stock=?, item_condition=?, image_path=?, file_path=?, page_count=?, file_updated_at=IF(?, NOW(), file_updated_at), status=?, admin_note=IF(? = 'pending', NULL, admin_note) WHERE id=?`,
      [data.title, data.description, data.course_code, data.price, data.stock, data.item_condition,
        image ? rel(image) : old.image_path, filePath, pageCount, filePath !== old.file_path, status, status, listingId]
    );
    if (image) removeFile(old.image_path);
    if (file && isNotes && old.file_path !== filePath) removeFile(old.file_path);

    // Wishlist feature: tell everyone who saved it when the price drops.
    if (data.price < Number(old.price)) {
      const [fans] = await db.query('SELECT user_id FROM wishlist WHERE listing_id = ?', [listingId]);
      for (const f of fans) {
        await notify(f.user_id, 'price_drop', `Price drop: "${data.title}" is now BDT ${data.price} (was ${Number(old.price)}).`, `/listing.html?id=${listingId}`);
      }
    }
    res.json({ ok: true, status });
  } catch (err) {
    cleanupUploads(req);
    throw err;
  }
});

// DELETE /api/listings/:id  - remove (archived if it already has orders)
router.delete('/:id', requireAuth, requireVerified, async (req, res) => {
  const listingId = id(req.params.id);
  const [[old]] = await db.query('SELECT * FROM listings WHERE id = ?', [listingId]);
  if (!old || old.seller_id !== req.user.id) fail(404, 'Listing not found.');
  const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM order_items WHERE listing_id = ?', [listingId]);
  if (n > 0) {
    await db.query("UPDATE listings SET status = 'archived' WHERE id = ?", [listingId]);
  } else {
    await db.query('DELETE FROM listings WHERE id = ?', [listingId]);
    removeFile(old.image_path);
    removeFile(old.file_path);
  }
  res.json({ ok: true });
});

// GET /api/listings/:id/preview  - watermarked first pages (public)
router.get('/:id/preview', async (req, res) => {
  const listingId = id(req.params.id);
  const [[l]] = await db.query('SELECT title, file_path, status FROM listings WHERE id = ?', [listingId]);
  if (!l || !l.file_path || !['approved', 'sold_out'].includes(l.status)) fail(404, 'No preview available.');
  const source = await storage.read(l.file_path);
  if (!source) fail(404, 'No preview available.');
  const pdf = await buildPreview(source, l.title, 2);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="preview-${listingId}.pdf"`);
  res.send(pdf);
});

// GET /api/listings/:id/download  - full PDF for buyers and the seller.
// Admins review files through /api/admin/listings/:id/file instead, which is logged and notifies the seller.
router.get('/:id/download', requireAuth, async (req, res) => {
  const listingId = id(req.params.id);
  const [[l]] = await db.query('SELECT title, file_path, seller_id FROM listings WHERE id = ?', [listingId]);
  if (!l || !l.file_path) fail(404, 'File not found.');
  let allowed = req.user.id === l.seller_id;
  if (!allowed) {
    const [p] = await db.query(
      `SELECT oi.id FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE oi.listing_id = ? AND o.buyer_id = ? AND oi.status = 'unlocked' LIMIT 1`, [listingId, req.user.id]);
    allowed = p.length > 0;
  }
  if (!allowed) fail(403, 'Buy these notes to unlock the download.');
  const safe = l.title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'notes';
  await storage.send(res, l.file_path, { download: `${safe}.pdf` });
});

// ---------------------------------------------------------- Q&A thread
router.post('/:id/questions', requireAuth, requireVerified, async (req, res) => {
  const listingId = id(req.params.id);
  const question = str(req.body.question, { name: 'Question', min: 5, max: 500 });
  const [[l]] = await db.query('SELECT id, title, seller_id, status FROM listings WHERE id = ?', [listingId]);
  if (!l || !['approved', 'sold_out'].includes(l.status)) fail(404, 'Listing not found.');
  if (l.seller_id === req.user.id) fail(400, 'You cannot ask a question on your own listing.');
  const [r] = await db.query('INSERT INTO inquiries (listing_id, user_id, question) VALUES (?, ?, ?)', [listingId, req.user.id, question]);
  await notify(l.seller_id, 'question', `${req.user.name} asked about "${l.title}": ${question.slice(0, 80)}`, `/listing.html?id=${listingId}#qa`);
  res.status(201).json({ id: r.insertId });
});

router.post('/questions/:qid/answer', requireAuth, requireVerified, async (req, res) => {
  const qid = id(req.params.qid);
  const answer = str(req.body.answer, { name: 'Answer', min: 2, max: 1000 });
  const [[q]] = await db.query(
    'SELECT i.id, i.user_id, i.listing_id, l.seller_id, l.title FROM inquiries i JOIN listings l ON l.id = i.listing_id WHERE i.id = ?', [qid]);
  if (!q || q.seller_id !== req.user.id) fail(404, 'Question not found.');
  await db.query('UPDATE inquiries SET answer = ?, answered_at = NOW() WHERE id = ?', [answer, qid]);
  await notify(q.user_id, 'answer', `The seller answered your question on "${q.title}".`, `/listing.html?id=${q.listing_id}#qa`);
  res.json({ ok: true });
});

module.exports = router;
