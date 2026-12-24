const db = require('../config/db');
const { pushLater } = require('./push');

let io = null;
const setIo = (instance) => { io = instance; };
const getIo = () => io;

// Save a notification, show it live in the user's open tabs, and send a web
// push to their devices when no EduMarket tab is on screen.
async function notify(userId, type, message, link = null) {
  const [r] = await db.query(
    'INSERT INTO notifications (user_id, type, message, link) VALUES (?, ?, ?, ?)',
    [userId, type, message.slice(0, 255), link]
  );
  if (io) {
    io.to(`user:${userId}`).emit('notification', {
      id: r.insertId, type, message, link, is_read: 0, created_at: new Date().toISOString(),
    });
  }
  pushLater(userId, { title: 'EduMarket', body: message, url: link || '/dashboard.html', tag: `notif-${type}` });
}

module.exports = { notify, setIo, getIo };
