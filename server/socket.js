// Socket.io: real-time chat + live notifications.
const { Server } = require('socket.io');
const db = require('./config/db');
const { loadUser } = require('./middleware/auth');
const { setIo, notify } = require('./utils/notify');
const { getCall } = require('./routes/calls');
const { sendMessage, getConversation, memberIds } = require('./routes/chat');

function initSocket(httpServer) {
  const io = new Server(httpServer);
  setIo(io);

  io.use(async (socket, next) => {
    try {
      const user = await loadUser(socket.handshake.auth?.token || '');
      if (!user || user.status !== 'active') return next(new Error('unauthorized'));
      socket.user = user;
      socket.data.userId = user.id;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.user.id}`);
    initCalls(io, socket);
    // Whether this tab is on screen, so pushes go only to people who are not looking (utils/push.js).
    socket.data.visible = socket.handshake.auth?.visible !== false;
    socket.on('presence', (d) => { socket.data.visible = !!d?.visible; });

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

// ------------------------------------------------------------ video calls
// Each confirmed online booking has a room "call:<bookingId>" for its tutor and
// student. The server checks access and relays the WebRTC offer, answer and ICE
// candidates; the audio and video go directly between the two browsers.
const lastWaitingNotice = new Map(); // bookingId -> time, so reloads do not spam

function initCalls(io, socket) {
  const leave = () => {
    const room = socket.data.callRoom;
    if (!room) return;
    socket.to(room).emit('call:peer-left');
    socket.leave(room);
    socket.data.callRoom = null;
  };

  socket.on('call:join', async (data, ack) => {
    try {
      const call = await getCall(Number(data?.bookingId), socket.user);
      if (!call.can_join) throw new Error(call.reason);
      const room = `call:${call.id}`;
      if (socket.data.callRoom && socket.data.callRoom !== room) leave();
      const others = (await io.in(room).fetchSockets()).filter((x) => x.id !== socket.id);
      // One tab per person: an older tab of the same user leaves the room.
      for (const old of others.filter((x) => x.data.userId === socket.user.id)) {
        old.emit('call:replaced');
        old.leave(room);
        old.data.callRoom = null;
      }
      const peerPresent = others.some((x) => x.data.userId !== socket.user.id);
      socket.join(room);
      socket.data.callRoom = room;
      socket.to(room).emit('call:peer-joined', { name: socket.user.name });
      if (!peerPresent && Date.now() - (lastWaitingNotice.get(call.id) || 0) > 5 * 60000) {
        lastWaitingNotice.set(call.id, Date.now());
        await notify(call.peer.id, 'booking', `${socket.user.name} is waiting in the video room for your ${call.course_code} session.`, `/call.html?booking=${call.id}`);
      }
      ack?.({ ok: true, peerPresent });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  // Offer, answer, ICE candidates and mute state, passed on to the other person in the room.
  socket.on('call:signal', (data) => {
    const room = socket.data.callRoom;
    if (!room || room !== `call:${Number(data?.bookingId)}`) return;
    socket.to(room).emit('call:signal', { description: data.description, candidate: data.candidate, state: data.state });
  });

  socket.on('call:leave', leave);
  socket.on('disconnect', leave);
}

module.exports = initSocket;
