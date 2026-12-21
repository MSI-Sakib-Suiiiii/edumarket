const router = require('express').Router();
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { id } = require('../utils/http');

router.use(requireAuth);

router.get('/', async (req, res) => {
  const [items] = await db.query('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 30', [req.user.id]);
  const [[{ unread }]] = await db.query('SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0', [req.user.id]);
  const [[{ messages }]] = await db.query(
    `SELECT COUNT(*) AS messages FROM messages m JOIN conversation_members me ON me.conversation_id = m.conversation_id AND me.user_id = ?
     WHERE m.id > me.last_read_id AND (m.sender_id IS NULL OR m.sender_id <> ?)`, [req.user.id, req.user.id]);
  res.json({ items, unread, unread_messages: messages });
});

router.put('/read-all', async (req, res) => {
  await db.query('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
  res.json({ ok: true });
});

router.put('/:id/read', async (req, res) => {
  await db.query('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [id(req.params.id), req.user.id]);
  res.json({ ok: true });
});

module.exports = router;
