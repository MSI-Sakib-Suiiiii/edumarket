// Messenger: direct chats between two people, and group chats an admin creates
// (for example a dispute chat with the buyer, the seller and the admin).
//
// Who can talk to whom:
//  - Verified students can start direct chats with other verified students.
//  - Admins can message anyone, including students whose ID is not verified yet.
//  - Students cannot start a chat with an admin, but can reply once the admin writes.
//  - Unverified students only see chats that include an admin.
//  - Only admins create groups, add or remove people, and close a group.
const router = require('express').Router();
const db = require('../config/db');
const { requireAuth, requireAdmin, verifiedError } = require('../middleware/auth');
const { getIo, notify } = require('../utils/notify');
const { pushLater } = require('../utils/push');
const { str, id, fail } = require('../utils/http');

const isAdmin = (u) => u.role === 'admin';

async function memberIds(convId) {
  const [rows] = await db.query('SELECT user_id FROM conversation_members WHERE conversation_id = ?', [convId]);
  return rows.map((r) => r.user_id);
}

// Load a conversation the user belongs to, or fail. Unverified students may only use chats with an admin in them.
async function getConversation(convId, user) {
  const [[c]] = await db.query(
    `SELECT c.*, EXISTS(SELECT 1 FROM conversation_members m JOIN users u ON u.id = m.user_id
       WHERE m.conversation_id = c.id AND u.role = 'admin') AS has_admin
     FROM conversations c JOIN conversation_members me ON me.conversation_id = c.id AND me.user_id = ?
     WHERE c.id = ?`, [user.id, convId]);
  if (!c) fail(404, 'Conversation not found.');
  const notVerified = verifiedError(user);
  if (notVerified && !c.has_admin) fail(403, notVerified);
  return c;
}

// Send a socket event to everyone in a conversation (plus any extra user ids).
async function emitTo(convId, event, payload, extra = []) {
  const io = getIo();
  if (!io) return;
  const ids = [...new Set([...(await memberIds(convId)), ...extra])];
  let target = io;
  ids.forEach((uid) => { target = target.to(`user:${uid}`); });
  target.emit(event, payload);
}

async function insertMessage(convId, senderId, body, kind = 'text') {
  const [r] = await db.query('INSERT INTO messages (conversation_id, sender_id, kind, body) VALUES (?, ?, ?, ?)', [convId, senderId, kind, body]);
  await db.query('UPDATE conversations SET last_message_at = NOW() WHERE id = ?', [convId]);
  if (senderId) await db.query('UPDATE conversation_members SET last_read_id = ? WHERE conversation_id = ? AND user_id = ?', [r.insertId, convId, senderId]);
  const [[msg]] = await db.query(
    `SELECT m.*, u.name AS sender_name, u.role AS sender_role FROM messages m LEFT JOIN users u ON u.id = m.sender_id WHERE m.id = ?`, [r.insertId]);
  await emitTo(convId, 'chat:message', msg);
  if (kind === 'text') {
    const [[c]] = await db.query('SELECT type, title FROM conversations WHERE id = ?', [convId]);
    for (const uid of await memberIds(convId)) {
      if (uid === senderId) continue;
      pushLater(uid, {
        title: c.type === 'group' ? `${msg.sender_name} in ${c.title}` : msg.sender_name,
        body: body.slice(0, 140), url: `/messages.html?c=${convId}`, tag: `chat-${convId}`,
      });
    }
  }
  return msg;
}
const systemNote = (convId, text) => insertMessage(convId, null, text, 'system');

// Used by both the REST route and the socket handler.
async function sendMessage(user, convId, rawBody) {
  const body = str(rawBody, { name: 'Message', max: 1000 });
  const c = await getConversation(convId, user);
  if (c.closed_at) fail(400, 'This chat was closed by the admin.');
  return insertMessage(c.id, user.id, body);
}

async function conversationDetail(c, user) {
  const [members] = await db.query(
    `SELECT u.id, u.name, u.role, u.id_status FROM conversation_members m JOIN users u ON u.id = m.user_id
     WHERE m.conversation_id = ? ORDER BY u.role = 'admin' DESC, u.name`, [c.id]);
  const [[listing]] = c.listing_id ? await db.query('SELECT id, title FROM listings WHERE id = ?', [c.listing_id]) : [[null]];
  const other = c.type === 'direct' ? members.find((m) => m.id !== user.id) : null;
  return {
    id: c.id, type: c.type, title: c.type === 'group' ? c.title : other?.name, report_id: c.report_id, closed_at: c.closed_at,
    listing_id: c.listing_id, listing_title: listing?.title || null, other, members,
  };
}

router.use(requireAuth);

// GET /api/chat  - my conversations, newest first
router.get('/', async (req, res) => {
  const uid = req.user.id;
  const onlyAdminChats = !!verifiedError(req.user);
  const [rows] = await db.query(
    `SELECT c.id, c.type, c.title, c.listing_id, c.report_id, c.closed_at, c.last_message_at, l.title AS listing_title,
       o.id AS other_id, o.name AS other_name, o.role AS other_role, o.id_status AS other_id_status,
       (SELECT COUNT(*) FROM conversation_members x WHERE x.conversation_id = c.id) AS member_count,
       (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_body,
       (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.id > me.last_read_id
          AND (m.sender_id IS NULL OR m.sender_id <> ?)) AS unread,
       EXISTS(SELECT 1 FROM conversation_members x JOIN users ux ON ux.id = x.user_id
          WHERE x.conversation_id = c.id AND ux.role = 'admin') AS has_admin
     FROM conversations c
     JOIN conversation_members me ON me.conversation_id = c.id AND me.user_id = ?
     LEFT JOIN users o ON c.type = 'direct' AND o.id = IF(c.user_a = ?, c.user_b, c.user_a)
     LEFT JOIN listings l ON l.id = c.listing_id
     ${onlyAdminChats ? 'HAVING has_admin = 1' : ''}
     ORDER BY c.last_message_at DESC`, [uid, uid, uid]);
  res.json(rows);
});

// POST /api/chat/start  { user_id, listing_id? }  - open (or reuse) a direct chat
router.post('/start', async (req, res) => {
  const me = req.user;
  const notVerified = verifiedError(me);
  if (notVerified) fail(403, notVerified);
  const otherId = id(req.body.user_id);
  if (otherId === me.id) fail(400, 'You cannot message yourself.');
  const [[other]] = await db.query("SELECT id, name, role, id_status FROM users WHERE id = ? AND status = 'active'", [otherId]);
  if (!other) fail(404, 'User not found.');

  const [a, b] = [Math.min(otherId, me.id), Math.max(otherId, me.id)];
  const [[existing]] = await db.query('SELECT id FROM conversations WHERE user_a = ? AND user_b = ?', [a, b]);
  if (!existing && !isAdmin(me)) {
    if (isAdmin(other)) fail(403, 'You can reply to the admin once they message you. To raise a problem, use Report on the listing, user or order.');
    if (verifiedError(other)) fail(403, 'This student cannot chat until their ID is verified.');
  }
  const listingId = req.body.listing_id ? id(req.body.listing_id) : null;
  let convId = existing?.id;
  if (convId) {
    if (listingId) await db.query('UPDATE conversations SET listing_id = ? WHERE id = ?', [listingId, convId]);
  } else {
    const [r] = await db.query(
      "INSERT INTO conversations (type, user_a, user_b, listing_id, created_by) VALUES ('direct', ?, ?, ?, ?)", [a, b, listingId, me.id]);
    convId = r.insertId;
    await db.query('INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?), (?, ?)', [convId, a, convId, b]);
  }
  res.json({ id: convId });
});

// POST /api/chat/groups  { title, user_ids: [...] }  - admin starts a group chat
router.post('/groups', requireAdmin, async (req, res) => {
  const title = str(req.body.title, { name: 'Group name', min: 3, max: 150 });
  const ids = Array.isArray(req.body.user_ids) ? [...new Set(req.body.user_ids.map(Number))].filter((n) => Number.isInteger(n) && n > 0) : [];
  if (!ids.length) fail(400, 'Add at least one person.');
  res.status(201).json({ id: await createGroup(req.user, title, ids) });
});

async function createGroup(admin, title, userIds, { reportId = null, listingId = null, intro } = {}) {
  const [found] = await db.query("SELECT id, name FROM users WHERE id IN (?) AND status = 'active'", [userIds]);
  if (found.length !== userIds.length) fail(400, 'Some of these people were not found or are suspended.');
  const [r] = await db.query(
    "INSERT INTO conversations (type, title, report_id, listing_id, created_by) VALUES ('group', ?, ?, ?, ?)", [title, reportId, listingId, admin.id]);
  const convId = r.insertId;
  const all = [...new Set([admin.id, ...userIds])];
  await db.query('INSERT INTO conversation_members (conversation_id, user_id) VALUES ?', [all.map((u) => [convId, u])]);
  await systemNote(convId, intro || `${admin.name} (admin) created this group with ${found.map((u) => u.name).join(', ')}.`);
  await Promise.all(found.filter((u) => u.id !== admin.id).map((u) =>
    notify(u.id, 'message', `The admin added you to a group chat: ${title}`, `/messages.html?c=${convId}`)));
  return convId;
}

// POST /api/chat/report/:reportId  - admin opens (or reopens) the group chat for a report or dispute
router.post('/report/:reportId', requireAdmin, async (req, res) => {
  const reportId = id(req.params.reportId);
  const [[existing]] = await db.query('SELECT id FROM conversations WHERE report_id = ?', [reportId]);
  if (existing) {
    // Another admin may open it later: make sure they are in the group.
    await db.query('INSERT IGNORE INTO conversation_members (conversation_id, user_id) VALUES (?, ?)', [existing.id, req.user.id]);
    return res.json({ id: existing.id });
  }
  const [[r]] = await db.query('SELECT * FROM reports WHERE id = ?', [reportId]);
  if (!r) fail(404, 'Report not found.');
  let people = [r.reporter_id];
  let title;
  let listingId = null;
  if (r.target_type === 'order_item') {
    const [[oi]] = await db.query(
      'SELECT oi.order_id, oi.title_snapshot, oi.seller_id, oi.listing_id, o.buyer_id FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.id = ?', [r.target_id]);
    if (!oi) fail(404, 'Order item not found.');
    people.push(oi.buyer_id, oi.seller_id);
    title = `Dispute: order #${oi.order_id}, ${oi.title_snapshot}`;
    listingId = oi.listing_id;
  } else if (r.target_type === 'listing') {
    const [[l]] = await db.query('SELECT id, title, seller_id FROM listings WHERE id = ?', [r.target_id]);
    if (!l) fail(404, 'Listing not found.');
    people.push(l.seller_id);
    title = `Report: ${l.title}`;
    listingId = l.id;
  } else {
    const [[u]] = await db.query('SELECT name FROM users WHERE id = ?', [r.target_id]);
    people.push(r.target_id);
    title = `Report about ${u?.name || 'a user'}`;
  }
  people = [...new Set(people)].filter((p) => p !== req.user.id);
  const convId = await createGroup(req.user, title.slice(0, 150), people, {
    reportId, listingId,
    intro: `${req.user.name} (admin) opened this chat to sort out report #${reportId}. Please explain what happened and try to agree on a solution. The admin will make the final decision.`,
  });
  res.status(201).json({ id: convId });
});

// GET /api/chat/:id  - conversation header: title, members, linked listing
router.get('/:id', async (req, res) => {
  const c = await getConversation(id(req.params.id), req.user);
  res.json(await conversationDetail(c, req.user));
});

// GET /api/chat/:id/messages  - history (also marks it read)
router.get('/:id/messages', async (req, res) => {
  const c = await getConversation(id(req.params.id), req.user);
  const [rows] = await db.query(
    `SELECT m.*, u.name AS sender_name, u.role AS sender_role FROM messages m LEFT JOIN users u ON u.id = m.sender_id
     WHERE m.conversation_id = ? ORDER BY m.id DESC LIMIT 300`, [c.id]);
  if (rows.length) await db.query('UPDATE conversation_members SET last_read_id = GREATEST(last_read_id, ?) WHERE conversation_id = ? AND user_id = ?', [rows[0].id, c.id, req.user.id]);
  res.json(rows.reverse());
});

// POST /api/chat/:id/messages  - fallback when sockets are unavailable
router.post('/:id/messages', async (req, res) => {
  res.status(201).json(await sendMessage(req.user, id(req.params.id), req.body.body));
});

// ------------------------------------------------- admin group controls
async function adminGroup(req) {
  const c = await getConversation(id(req.params.id), req.user);
  if (c.type !== 'group') fail(400, 'Only group chats can be changed.');
  return c;
}

// POST /api/chat/:id/members  { user_id }
router.post('/:id/members', requireAdmin, async (req, res) => {
  const c = await adminGroup(req);
  const userId = id(req.body.user_id);
  const [[u]] = await db.query("SELECT id, name FROM users WHERE id = ? AND status = 'active'", [userId]);
  if (!u) fail(404, 'User not found.');
  const [r] = await db.query('INSERT IGNORE INTO conversation_members (conversation_id, user_id) VALUES (?, ?)', [c.id, userId]);
  if (!r.affectedRows) fail(400, `${u.name} is already in this chat.`);
  await systemNote(c.id, `${req.user.name} (admin) added ${u.name}.`);
  await notify(userId, 'message', `The admin added you to a group chat: ${c.title}`, `/messages.html?c=${c.id}`);
  await emitTo(c.id, 'chat:update', { conversationId: c.id });
  res.json({ ok: true });
});

// DELETE /api/chat/:id/members/:userId
router.delete('/:id/members/:userId', requireAdmin, async (req, res) => {
  const c = await adminGroup(req);
  const userId = id(req.params.userId);
  if (userId === req.user.id) fail(400, 'You cannot remove yourself.');
  const [[u]] = await db.query('SELECT name FROM users WHERE id = ?', [userId]);
  const [r] = await db.query('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?', [c.id, userId]);
  if (!r.affectedRows) fail(404, 'That person is not in this chat.');
  await systemNote(c.id, `${req.user.name} (admin) removed ${u?.name || 'a member'}.`);
  await emitTo(c.id, 'chat:update', { conversationId: c.id, removed: userId }, [userId]);
  res.json({ ok: true });
});

// PUT /api/chat/:id/close  { closed: true|false }
router.put('/:id/close', requireAdmin, async (req, res) => {
  const c = await adminGroup(req);
  const closed = req.body.closed !== false;
  await db.query('UPDATE conversations SET closed_at = ? WHERE id = ?', [closed ? new Date() : null, c.id]);
  await systemNote(c.id, closed ? `${req.user.name} (admin) closed this chat. It is now read-only.` : `${req.user.name} (admin) reopened this chat.`);
  await emitTo(c.id, 'chat:update', { conversationId: c.id });
  res.json({ ok: true });
});

module.exports = router;
module.exports.sendMessage = sendMessage;
module.exports.getConversation = getConversation;
module.exports.memberIds = memberIds;
module.exports.systemNote = systemNote;
module.exports.emitTo = emitTo;
