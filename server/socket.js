// Socket.io: real-time chat + live notifications.
const { Server } = require('socket.io');
const db = require('./config/db');
const { loadUser } = require('./middleware/auth');
const { setIo } = require('./utils/notify');
const { sendMessage } = require('./routes/chat');

function initSocket(httpServer) {
  const io = new Server(httpServer);
  setIo(io);

  io.use(async (socket, next) => {
    try {
      const user = await loadUser(socket.handshake.auth?.token || '');
      if (!user || user.status !== 'active') return next(new Error('unauthorized'));
      socket.user = user;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.user.id}`);

    socket.on('chat:send', async (data, ack) => {
      try {
        const msg = await sendMessage(socket.user, Number(data?.conversationId), data?.body);
        ack?.({ ok: true, message: msg });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('chat:typing', async (data) => {
      const convId = Number(data?.conversationId);
      if (!convId) return;
      const [rows] = await db.query('SELECT user_a, user_b FROM conversations WHERE id = ?', [convId]);
      const c = rows[0];
      if (!c || (c.user_a !== socket.user.id && c.user_b !== socket.user.id)) return;
      const other = c.user_a === socket.user.id ? c.user_b : c.user_a;
      io.to(`user:${other}`).emit('chat:typing', { conversationId: convId, name: socket.user.name });
    });
  });

  return io;
}

module.exports = initSocket;
