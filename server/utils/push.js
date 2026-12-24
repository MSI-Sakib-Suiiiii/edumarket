// Web push notifications (Push API + VAPID).
//
// The VAPID key pair identifies this server to the browsers' push services.
// It comes from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY if set; otherwise one is
// generated on first use and saved in app_settings, so it survives restarts
// without any setup on the host.
//
// A push is only sent when the user has no EduMarket tab visible on screen.
// Open tabs already show the same thing live through Socket.io.
const webpush = require('web-push');
const db = require('../config/db');
// Loaded lazily: notify.js also requires this file.
const getIo = () => require('./notify').getIo();

let ready = null;

async function loadKeys() {
  let publicKey = process.env.VAPID_PUBLIC_KEY;
  let privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    const [rows] = await db.query("SELECT value FROM app_settings WHERE name = 'vapid_keys'");
    if (rows.length) ({ publicKey, privateKey } = JSON.parse(rows[0].value));
    else {
      ({ publicKey, privateKey } = webpush.generateVAPIDKeys());
      // INSERT IGNORE: if two processes race, the first key pair wins and both read it back.
      await db.query("INSERT IGNORE INTO app_settings (name, value) VALUES ('vapid_keys', ?)", [JSON.stringify({ publicKey, privateKey })]);
      const [[row]] = await db.query("SELECT value FROM app_settings WHERE name = 'vapid_keys'");
      ({ publicKey, privateKey } = JSON.parse(row.value));
    }
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@edumarket.test', publicKey, privateKey);
  return publicKey;
}

const publicKey = () => (ready ||= loadKeys().catch((err) => { ready = null; throw err; }));

// True if one of the user's tabs is open and on screen (reported by the browser, see core.js).
async function isOnScreen(userId) {
  const io = getIo();
  if (!io) return false;
  return (await io.in(`user:${userId}`).fetchSockets()).some((s) => s.data.visible);
}

// payload: { title, body, url, tag }
async function sendPush(userId, payload, { evenIfOnScreen = false } = {}) {
  await publicKey();
  if (!evenIfOnScreen && (await isOnScreen(userId))) return 0;
  const [subs] = await db.query('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?', [userId]);
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 6 * 3600 });
      sent += 1;
    } catch (err) {
      // 404/410: the browser dropped this subscription, so forget it.
      if ([404, 410].includes(err.statusCode)) await db.query('DELETE FROM push_subscriptions WHERE id = ?', [s.id]);
      else console.warn('Push failed:', err.statusCode || err.message);
    }
  }));
  return sent;
}

// Fire and forget: a push problem must never break the request that caused it.
const pushLater = (userId, payload) => { sendPush(userId, payload).catch((err) => console.warn('Push failed:', err.message)); };

module.exports = { publicKey, sendPush, pushLater };
