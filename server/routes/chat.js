const router = require('express').Router();
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { getIo } = require('../utils/notify');
const { str, id, fail } = require('../utils/http');

async function getConversation(convId, userId) {
  const [[c]] = await db.query('SELECT * FROM conversations WHERE id = ?', [convId]);
  if (!c || (c.user_a !== userId && c.user_b !== userId)) fail(404, 'Conversation not found.');
  return c;
}

// Used by both the REST route and the socket handler.
async function sendMessage(user, convId, rawBody) {
  const body = str(rawBody, { name: 'Message', max: 1000 });
  const c = await getConversation(convId, user.id);
  const [r] = await db.query('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)', [c.id, user.id, body]);
  await db.query('UPDATE conversations SET last_message_at = NOW() WHERE id = ?', [c.id]);
  const [[msg]] = await db.query('SELECT * FROM messages WHERE id = ?', [r.insertId]);
  const payload = { ...msg, sender_name: user.name };
  const io = getIo();
  if (io) {
    io.to(`user:${c.user_a}`).to(`user:${c.user_b}`).emit('chat:message', payload);
  }
  return payload;
}

router.use(requireAuth);

// GET /api/chat  - my conversations
router.get('/', async (req, res) => {
  const uid = req.user.id;
  const [rows] = await db.query(
    `SELECT c.id, c.listing_id, c.last_message_at, l.title AS listing_title,
       o.id AS other_id, o.name AS other_name, o.id_status AS other_id_status,
       (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_body,
       (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> ? AND m.is_read = 0) AS unread
     FROM conversations c
     JOIN users o ON o.id = IF(c.user_a = ?, c.user_b, c.user_a)
     LEFT JOIN listings l ON l.id = c.listing_id
     WHERE c.user_a = ? OR c.user_b = ? ORDER BY c.last_message_at DESC`, [uid, uid, uid, uid]);
  res.json(rows);
});

// POST /api/chat/start  { user_id, listing_id? }  - open (or reuse) a conversation
router.post('/start', async (req, res) => {
  const other = id(req.body.user_id);
  if (other === req.user.id) fail(400, 'You cannot message yourself.');
  const [[u]] = await db.query("SELECT id FROM users WHERE id = ? AND status = 'active'", [other]);
  if (!u) fail(404, 'User not found.');
  const listingId = req.body.listing_id ? id(req.body.listing_id) : null;
  const [a, b] = [Math.min(other, req.user.id), Math.max(other, req.user.id)];
  await db.query(
    `INSERT INTO conversations (user_a, user_b, listing_id) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE listing_id = COALESCE(VALUES(listing_id), listing_id)`, [a, b, listingId]);
  const [[c]] = await db.query('SELECT id FROM conversations WHERE user_a = ? AND user_b = ?', [a, b]);
  res.json({ id: c.id });
});

// GET /api/chat/:id/messages  - history (also marks them read)
router.get('/:id/messages', async (req, res) => {
  const c = await getConversation(id(req.params.id), req.user.id);
  const [rows] = await db.query(
    `SELECT m.*, u.name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id
     WHERE m.conversation_id = ? ORDER BY m.id DESC LIMIT 200`, [c.id]);
  await db.query('UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id <> ?', [c.id, req.user.id]);
  res.json(rows.reverse());
});

// POST /api/chat/:id/messages  - fallback when sockets are unavailable
router.post('/:id/messages', async (req, res) => {
  res.status(201).json(await sendMessage(req.user, id(req.params.id), req.body.body));
});

module.exports = router;
module.exports.sendMessage = sendMessage;
