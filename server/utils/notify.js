const db = require('../config/db');

let io = null;
const setIo = (instance) => { io = instance; };
const getIo = () => io;

// Save a notification and push it live to the user's socket room.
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
}

module.exports = { notify, setIo, getIo };
