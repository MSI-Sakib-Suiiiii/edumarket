const router = require('express').Router();
const db = require('../config/db');
const { requireAuth, requireVerified } = require('../middleware/auth');
const { id, fail } = require('../utils/http');

router.use(requireAuth, requireVerified);

router.get('/', async (req, res) => {
  const [rows] = await db.query(
    `SELECT l.id, l.title, l.course_code, l.category, l.price, l.status, l.image_path, l.stock, u.name AS seller_name, w.created_at AS saved_at
     FROM wishlist w JOIN listings l ON l.id = w.listing_id JOIN users u ON u.id = l.seller_id
     WHERE w.user_id = ? ORDER BY w.created_at DESC`, [req.user.id]);
  res.json(rows);
});

router.post('/:listingId', async (req, res) => {
  const listingId = id(req.params.listingId);
  const [[l]] = await db.query('SELECT seller_id, status FROM listings WHERE id = ?', [listingId]);
  if (!l || !['approved', 'sold_out'].includes(l.status)) fail(404, 'Listing not found.');
  if (l.seller_id === req.user.id) fail(400, 'You cannot save your own listing.');
  await db.query('INSERT IGNORE INTO wishlist (user_id, listing_id) VALUES (?, ?)', [req.user.id, listingId]);
  res.status(201).json({ wishlisted: true });
});

router.delete('/:listingId', async (req, res) => {
  await db.query('DELETE FROM wishlist WHERE user_id = ? AND listing_id = ?', [req.user.id, id(req.params.listingId)]);
  res.json({ wishlisted: false });
});

module.exports = router;
