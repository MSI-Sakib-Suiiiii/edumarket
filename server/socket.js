// Socket.io: real-time chat + live notifications.
const { Server } = require('socket.io');
const db = require('./config/db');
const { loadUser } = require('./middleware/auth');
const { setIo } = require('./utils/notify');
const { sendMessage, getConversation, memberIds } = require('./routes/chat');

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
        // Re-read the ID status so a student verified mid-session can chat without reconnecting.
        // sendMessage checks membership and who this student may talk to.
        const [[fresh]] = await db.query('SELECT id_status FROM users WHERE id = ?', [socket.user.id]);
        socket.user.id_status = fresh?.id_status;
        const msg = await sendMessage(socket.user, Number(data?.conversationId), data?.body);
        ack?.({ ok: true, message: msg });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('chat:typing', async (data) => {
      const convId = Number(data?.conversationId);
      if (!convId) return;
      try {
        await getConversation(convId, socket.user); // must be a member
        (await memberIds(convId)).filter((uid) => uid !== socket.user.id)
          .forEach((uid) => io.to(`user:${uid}`).emit('chat:typing', { conversationId: convId, name: socket.user.name }));
      } catch { /* not a member: ignore */ }
    });
  });

  return io;
}

module.exports = initSocket;
