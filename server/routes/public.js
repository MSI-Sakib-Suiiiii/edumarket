// Courses, public profiles, home-page data and personal recommendations.
const router = require('express').Router();
const db = require('../config/db');
const { optionalAuth } = require('../middleware/auth');
const { id, fail } = require('../utils/http');

router.get('/courses', async (req, res) => {
  const [rows] = await db.query(
    `SELECT c.*, (SELECT COUNT(*) FROM listings l WHERE l.course_code = c.code AND l.status = 'approved') AS listings,
       (SELECT COUNT(*) FROM tutoring_slots s WHERE s.course_code = c.code AND s.status = 'open' AND s.start_time > NOW()) AS open_slots
     FROM courses c ORDER BY c.department, c.code`);
  res.json(rows);
});

router.get('/stats', async (req, res) => {
  const [[s]] = await db.query(
    `SELECT (SELECT COUNT(*) FROM listings WHERE status = 'approved') AS listings,
       (SELECT COUNT(*) FROM users WHERE role = 'student' AND status = 'active') AS students,
       (SELECT COUNT(*) FROM order_items WHERE fulfillment = 'digital') AS downloads,
       (SELECT COUNT(DISTINCT tutor_id) FROM tutoring_slots WHERE status <> 'cancelled') AS tutors`);
  const [cats] = await db.query(
    `SELECT l.category, COUNT(*) AS n FROM listings l JOIN users u ON u.id = l.seller_id
     WHERE l.status = 'approved' AND u.status = 'active' GROUP BY l.category`);
  s.by_category = Object.fromEntries(cats.map((c) => [c.category, c.n]));
  res.json(s);
});

// GET /api/users/:id  - public seller / tutor profile
router.get('/users/:id', async (req, res) => {
  const userId = id(req.params.id);
  const [[u]] = await db.query(
    `SELECT u.id, u.name, u.department, u.bio, u.id_status, u.created_at,
       (SELECT ROUND(AVG(r.rating),1) FROM reviews r JOIN listings l ON l.id = r.listing_id WHERE l.seller_id = u.id) AS seller_rating,
       (SELECT COUNT(*) FROM reviews r JOIN listings l ON l.id = r.listing_id WHERE l.seller_id = u.id) AS seller_reviews,
       (SELECT COUNT(*) FROM order_items oi WHERE oi.seller_id = u.id AND oi.status <> 'cancelled') AS sales,
       (SELECT ROUND(AVG(b.tutor_rating),1) FROM tutoring_bookings b JOIN tutoring_slots s ON s.id = b.slot_id WHERE s.tutor_id = u.id AND b.tutor_rating IS NOT NULL) AS tutor_rating,
       (SELECT COUNT(*) FROM tutoring_bookings b JOIN tutoring_slots s ON s.id = b.slot_id WHERE s.tutor_id = u.id AND b.status = 'completed') AS sessions
     FROM users u WHERE u.id = ? AND u.role = 'student' AND u.status = 'active'`, [userId]);
  if (!u) fail(404, 'Profile not found.');
  const [reviews] = await db.query(
    `SELECT r.rating, r.comment, r.created_at, l.title, u.name AS reviewer FROM reviews r
     JOIN listings l ON l.id = r.listing_id JOIN users u ON u.id = r.reviewer_id WHERE l.seller_id = ? ORDER BY r.created_at DESC LIMIT 10`, [userId]);
  res.json({ ...u, reviews });
});

// GET /api/recommendations  - "picked for you" on the home page
// Uses the courses you bought for or tutored in, then your department, then popularity.
router.get('/recommendations', optionalAuth, async (req, res) => {
  const select = `SELECT l.id, l.title, l.course_code, c.department, l.category, l.item_condition, l.price, l.stock, l.image_path, l.page_count, l.views,
      u.id AS seller_id, u.name AS seller_name, u.id_status AS seller_id_status,
      (SELECT ROUND(AVG(r.rating),1) FROM reviews r WHERE r.listing_id = l.id) AS rating,
      (SELECT COUNT(*) FROM reviews r WHERE r.listing_id = l.id) AS review_count
    FROM listings l JOIN users u ON u.id = l.seller_id JOIN courses c ON c.code = l.course_code
    WHERE l.status = 'approved' AND u.status = 'active'`;
  if (!req.user || req.user.role !== 'student') {
    const [rows] = await db.query(`${select} ORDER BY l.views DESC LIMIT 8`);
    return res.json({ reason: 'Popular listings right now', items: rows });
  }
  const uid = req.user.id;
  const [rows] = await db.query(
    `${select} AND l.seller_id <> ?
       AND l.id NOT IN (SELECT oi.listing_id FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.buyer_id = ?)
     ORDER BY
       (l.course_code IN (SELECT l2.course_code FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN listings l2 ON l2.id = oi.listing_id WHERE o.buyer_id = ?)
        OR l.course_code IN (SELECT s.course_code FROM tutoring_bookings b JOIN tutoring_slots s ON s.id = b.slot_id WHERE b.student_id = ?)) DESC,
       (c.department = ?) DESC, l.views DESC
     LIMIT 8`, [uid, uid, uid, uid, req.user.department]);
  res.json({ reason: `Based on your ${req.user.department} courses`, items: rows });
});

module.exports = router;
