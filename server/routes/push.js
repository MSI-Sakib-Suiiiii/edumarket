// Web push subscriptions. The browser side is in public/js/core.js (enablePush) and public/sw.js.
const router = require('express').Router();
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { publicKey, sendPush } = require('../utils/push');
const { str, fail } = require('../utils/http');

// GET /api/push/key  - the server's public VAPID key, needed to subscribe
router.get('/key', async (req, res) => {
  res.json({ key: await publicKey() });
});

// POST /api/push/subscribe  { endpoint, keys: { p256dh, auth } }  - this browser wants notifications
router.post('/subscribe', requireAuth, async (req, res) => {
  const endpoint = str(req.body.endpoint, { name: 'Endpoint', max: 500 });
  if (!/^https:\/\//.test(endpoint)) fail(400, 'Invalid push endpoint.');
  const p256dh = str(req.body.keys?.p256dh, { name: 'Key', max: 200 });
  const auth = str(req.body.keys?.auth, { name: 'Auth', max: 100 });
  // The same browser may switch accounts: the endpoint then moves to the new user.
  await db.query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth)`,
    [req.user.id, endpoint, p256dh, auth]);
  res.status(201).json({ ok: true });
});

// POST /api/push/unsubscribe  { endpoint }
router.post('/unsubscribe', requireAuth, async (req, res) => {
  await db.query('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', [String(req.body.endpoint || ''), req.user.id]);
  res.json({ ok: true });
});

// POST /api/push/test  - send a test notification to all of my devices
router.post('/test', requireAuth, async (req, res) => {
  const sent = await sendPush(req.user.id, { title: 'EduMarket', body: 'Notifications work on this device.', url: '/dashboard.html#profile', tag: 'test' }, { evenIfOnScreen: true });
  if (!sent) fail(400, 'No device is subscribed yet. Turn on notifications first.');
  res.json({ ok: true, sent });
});

module.exports = router;
