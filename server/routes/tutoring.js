const router = require('express').Router();
const db = require('../config/db');
const { requireAuth, optionalAuth, requireStudent, requireVerified, requireSeller } = require('../middleware/auth');
const { notify } = require('../utils/notify');
const { str, num, oneOf, id, fail, dateTime } = require('../utils/http');

const SLOT_SELECT = `
  SELECT s.*, c.title AS course_title, c.department, u.name AS tutor_name, u.id_status AS tutor_id_status,
    (SELECT ROUND(AVG(b.tutor_rating),1) FROM tutoring_bookings b JOIN tutoring_slots s2 ON s2.id = b.slot_id WHERE s2.tutor_id = s.tutor_id AND b.tutor_rating IS NOT NULL) AS tutor_rating,
    (SELECT COUNT(*) FROM tutoring_bookings b JOIN tutoring_slots s2 ON s2.id = b.slot_id WHERE s2.tutor_id = s.tutor_id AND b.tutor_rating IS NOT NULL) AS tutor_reviews
  FROM tutoring_slots s JOIN courses c ON c.code = s.course_code JOIN users u ON u.id = s.tutor_id`;

// GET /api/tutoring/slots?from=YYYY-MM-DD&to=YYYY-MM-DD&course=&dept=  - public, upcoming slots
router.get('/slots', optionalAuth, async (req, res) => {
  const where = ["s.status <> 'cancelled'", 's.start_time >= NOW()', "u.status = 'active'"];
  const params = [];
  if (req.query.from) { where.push('s.start_time >= ?'); params.push(`${req.query.from} 00:00:00`); }
  if (req.query.to) { where.push('s.start_time <= ?'); params.push(`${req.query.to} 23:59:59`); }
  if (req.query.course) { where.push('s.course_code = ?'); params.push(req.query.course); }
  if (req.query.dept) { where.push('c.department = ?'); params.push(req.query.dept); }
  const [rows] = await db.query(`${SLOT_SELECT} WHERE ${where.join(' AND ')} ORDER BY s.start_time LIMIT 200`, params);
  res.json(rows);
});

// GET /api/tutoring/tutors/:id/reviews  - post-session ratings for a tutor
router.get('/tutors/:id/reviews', async (req, res) => {
  const [rows] = await db.query(
    `SELECT b.tutor_rating AS rating, b.tutor_feedback AS comment, b.rated_at, u.name AS student, s.course_code
     FROM tutoring_bookings b JOIN tutoring_slots s ON s.id = b.slot_id JOIN users u ON u.id = b.student_id
     WHERE s.tutor_id = ? AND b.tutor_rating IS NOT NULL ORDER BY b.rated_at DESC LIMIT 20`, [id(req.params.id)]);
  res.json(rows);
});

// GET /api/tutoring/mine  - my slots as a tutor, with their bookings
router.get('/mine', requireAuth, async (req, res) => {
  const [slots] = await db.query(`${SLOT_SELECT} WHERE s.tutor_id = ? AND s.status <> 'cancelled' ORDER BY s.start_time DESC`, [req.user.id]);
  if (slots.length) {
    const [bookings] = await db.query(
      `SELECT b.*, u.name AS student_name, u.phone AS student_phone FROM tutoring_bookings b JOIN users u ON u.id = b.student_id
       WHERE b.slot_id IN (?) ORDER BY b.created_at DESC`, [slots.map((s) => s.id)]);
    slots.forEach((s) => { s.bookings = bookings.filter((b) => b.slot_id === s.id); });
  }
  res.json(slots);
});

// GET /api/tutoring/bookings  - sessions I booked as a student
router.get('/bookings', requireAuth, async (req, res) => {
  const [rows] = await db.query(
    `SELECT b.*, s.course_code, s.start_time, s.end_time, s.rate, s.mode, s.location, s.tutor_id, u.name AS tutor_name, c.title AS course_title
     FROM tutoring_bookings b JOIN tutoring_slots s ON s.id = b.slot_id JOIN users u ON u.id = s.tutor_id JOIN courses c ON c.code = s.course_code
     WHERE b.student_id = ? ORDER BY s.start_time DESC`, [req.user.id]);
  res.json(rows);
});

// POST /api/tutoring/slots  - publish an hourly slot
router.post('/slots', requireAuth, requireVerified, requireStudent, requireSeller, async (req, res) => {
  const course = str(req.body.course_code, { name: 'Course' });
  const start = dateTime(req.body.start_time, 'Start time');
  const end = dateTime(req.body.end_time, 'End time');
  const rate = num(req.body.rate, { name: 'Hourly rate', min: 50, max: 5000 });
  const mode = oneOf(req.body.mode, ['in_person', 'online'], 'Mode');
  // Online sessions happen in the built-in video room (routes/calls.js).
  const location = mode === 'online'
    ? (str(req.body.location, { name: 'Location', max: 150, required: false }) || 'EduMarket video call')
    : str(req.body.location, { name: 'Location', min: 2, max: 150 });
  const [c] = await db.query('SELECT code FROM courses WHERE code = ?', [course]);
  if (!c.length) fail(400, 'Pick a course from the list.');
  const [[check]] = await db.query(
    'SELECT ? > NOW() AS future, TIMESTAMPDIFF(MINUTE, ?, ?) AS minutes', [start, start, end]);
  if (!check.future) fail(400, 'The slot must start in the future.');
  if (check.minutes < 30 || check.minutes > 240) fail(400, 'A slot must be between 30 minutes and 4 hours long.');
  const [overlap] = await db.query(
    "SELECT id FROM tutoring_slots WHERE tutor_id = ? AND status <> 'cancelled' AND start_time < ? AND end_time > ?", [req.user.id, end, start]);
  if (overlap.length) fail(400, 'This overlaps one of your other slots.');
  const [r] = await db.query(
    'INSERT INTO tutoring_slots (tutor_id, course_code, start_time, end_time, rate, mode, location) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [req.user.id, course, start, end, rate, mode, location]);
  res.status(201).json({ id: r.insertId });
});

// DELETE /api/tutoring/slots/:id  - cancel my slot
router.delete('/slots/:id', requireAuth, requireVerified, async (req, res) => {
  const slotId = id(req.params.id);
  const [[s]] = await db.query('SELECT * FROM tutoring_slots WHERE id = ?', [slotId]);
  if (!s || s.tutor_id !== req.user.id) fail(404, 'Slot not found.');
  const [active] = await db.query("SELECT * FROM tutoring_bookings WHERE slot_id = ? AND status IN ('requested','confirmed')", [slotId]);
  await db.query("UPDATE tutoring_slots SET status = 'cancelled' WHERE id = ?", [slotId]);
  for (const b of active) {
    await db.query("UPDATE tutoring_bookings SET status = 'cancelled' WHERE id = ?", [b.id]);
    await notify(b.student_id, 'booking', `${req.user.name} cancelled the ${s.course_code} session on ${s.start_time.slice(0, 16)}.`, '/dashboard.html#bookings');
  }
  res.json({ ok: true });
});

// POST /api/tutoring/slots/:id/book  - request a slot
router.post('/slots/:id/book', requireAuth, requireVerified, requireStudent, async (req, res) => {
  const slotId = id(req.params.id);
  const note = str(req.body.note, { name: 'Note', max: 300, required: false });
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [[s]] = await conn.query('SELECT * FROM tutoring_slots WHERE id = ? FOR UPDATE', [slotId]);
    if (!s || s.status === 'cancelled') fail(404, 'Slot not found.');
    if (s.tutor_id === req.user.id) fail(400, 'You cannot book your own slot.');
    if (s.status !== 'open') fail(400, 'Someone already booked this slot.');
    const [[{ future }]] = await conn.query('SELECT ? > NOW() AS future', [s.start_time]);
    if (!future) fail(400, 'This slot has already started.');
    const [r] = await conn.query('INSERT INTO tutoring_bookings (slot_id, student_id, note) VALUES (?, ?, ?)', [slotId, req.user.id, note]);
    await conn.query("UPDATE tutoring_slots SET status = 'booked' WHERE id = ?", [slotId]);
    await conn.commit();
    await notify(s.tutor_id, 'booking', `${req.user.name} requested your ${s.course_code} slot on ${s.start_time.slice(0, 16)}.`, '/dashboard.html#tutoring');
    res.status(201).json({ id: r.insertId, status: 'requested' });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

async function loadBooking(bookingId) {
  const [[b]] = await db.query(
    `SELECT b.*, s.tutor_id, s.course_code, s.start_time, s.end_time FROM tutoring_bookings b
     JOIN tutoring_slots s ON s.id = b.slot_id WHERE b.id = ?`, [bookingId]);
  if (!b) fail(404, 'Booking not found.');
  return b;
}

// PUT /api/tutoring/bookings/:id  - tutor: confirm / decline / complete; student: cancel
router.put('/bookings/:id', requireAuth, requireVerified, async (req, res) => {
  const b = await loadBooking(id(req.params.id));
  const action = oneOf(req.body.action, ['confirm', 'decline', 'complete', 'cancel'], 'Action');
  const when = b.start_time.slice(0, 16);

  if (action === 'cancel') {
    if (b.student_id !== req.user.id) fail(403, 'Only the student can cancel this booking.');
    if (!['requested', 'confirmed'].includes(b.status)) fail(400, 'This booking cannot be cancelled now.');
    await db.query("UPDATE tutoring_bookings SET status = 'cancelled' WHERE id = ?", [b.id]);
    await db.query("UPDATE tutoring_slots SET status = 'open' WHERE id = ? AND start_time > NOW()", [b.slot_id]);
    await notify(b.tutor_id, 'booking', `${req.user.name} cancelled the ${b.course_code} session on ${when}.`, '/dashboard.html#tutoring');
    return res.json({ ok: true });
  }

  if (b.tutor_id !== req.user.id) fail(403, 'Only the tutor can do this.');
  if (action === 'confirm' || action === 'decline') {
    if (b.status !== 'requested') fail(400, 'This request was already handled.');
    const status = action === 'confirm' ? 'confirmed' : 'declined';
    await db.query('UPDATE tutoring_bookings SET status = ? WHERE id = ?', [status, b.id]);
    if (status === 'declined') await db.query("UPDATE tutoring_slots SET status = 'open' WHERE id = ?", [b.slot_id]);
    await notify(b.student_id, 'booking', `Your ${b.course_code} session on ${when} was ${status} by ${req.user.name}.`, '/dashboard.html#bookings');
  } else {
    if (b.status !== 'confirmed') fail(400, 'Only confirmed sessions can be marked complete.');
    const [[{ started }]] = await db.query('SELECT ? <= NOW() AS started', [b.start_time]);
    if (!started) fail(400, 'You can mark it complete after the session starts.');
    await db.query("UPDATE tutoring_bookings SET status = 'completed' WHERE id = ?", [b.id]);
    await notify(b.student_id, 'booking', `Your ${b.course_code} session with ${req.user.name} is complete. Rate your tutor.`, '/dashboard.html#bookings');
  }
  res.json({ ok: true });
});

// POST /api/tutoring/bookings/:id/rate  - student rates the tutor after the session
router.post('/bookings/:id/rate', requireAuth, requireVerified, async (req, res) => {
  const b = await loadBooking(id(req.params.id));
  if (b.student_id !== req.user.id) fail(403, 'Only the student who booked can rate.');
  if (b.status !== 'completed') fail(400, 'You can rate after the session is completed.');
  if (b.tutor_rating) fail(400, 'You already rated this session.');
  const rating = num(req.body.rating, { name: 'Rating', min: 1, max: 5, integer: true });
  const feedback = str(req.body.feedback, { name: 'Feedback', max: 500, required: false });
  await db.query('UPDATE tutoring_bookings SET tutor_rating = ?, tutor_feedback = ?, rated_at = NOW() WHERE id = ?', [rating, feedback, b.id]);
  await notify(b.tutor_id, 'review', `${req.user.name} rated your ${b.course_code} session ${rating}/5.`, '/dashboard.html#tutoring');
  res.status(201).json({ ok: true });
});

module.exports = router;
