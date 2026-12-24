// Video tutoring: a private call room for each confirmed online booking.
// The media goes browser to browser (WebRTC); the server only checks who may
// join and relays the connection setup messages over Socket.io (see socket.js).
const express = require('express');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { fail, id } = require('../utils/http');

const router = express.Router();
const OPENS_BEFORE_MIN = 15; // the room opens 15 minutes before the start
const CLOSES_AFTER_MIN = 30; // and closes 30 minutes after the end

// Loads a booking for one of its two participants, with the room's time window.
async function getCall(bookingId, user) {
  const [[b]] = await db.query(
    `SELECT b.id, b.status, b.student_id, s.tutor_id, s.mode, s.course_code, s.start_time, s.end_time,
       c.title AS course_title, st.name AS student_name, t.name AS tutor_name,
       s.start_time - INTERVAL ${OPENS_BEFORE_MIN} MINUTE AS opens_at,
       s.end_time + INTERVAL ${CLOSES_AFTER_MIN} MINUTE AS closes_at,
       NOW() >= s.start_time - INTERVAL ${OPENS_BEFORE_MIN} MINUTE AS opened,
       NOW() > s.end_time + INTERVAL ${CLOSES_AFTER_MIN} MINUTE AS closed,
       NOW() AS server_now
     FROM tutoring_bookings b JOIN tutoring_slots s ON s.id = b.slot_id
     JOIN courses c ON c.code = s.course_code
     JOIN users st ON st.id = b.student_id JOIN users t ON t.id = s.tutor_id
     WHERE b.id = ?`, [bookingId]);
  if (!b || (user.id !== b.student_id && user.id !== b.tutor_id)) fail(404, 'Session not found.');
  const isTutor = user.id === b.tutor_id;
  let blocked = null;
  if (b.mode !== 'online') blocked = 'This is an in-person session, so it has no video room.';
  else if (!['confirmed', 'completed'].includes(b.status)) blocked = b.status === 'requested' ? 'The tutor has not confirmed this session yet.' : `This session was ${b.status}.`;
  else if (b.closed) blocked = 'This session has ended, so the video room is closed.';
  else if (!b.opened) blocked = `The video room opens ${OPENS_BEFORE_MIN} minutes before the session starts.`;
  return {
    id: b.id, course_code: b.course_code, course_title: b.course_title, start_time: b.start_time, end_time: b.end_time,
    opens_at: b.opens_at, closes_at: b.closes_at, server_now: b.server_now,
    role: isTutor ? 'tutor' : 'student',
    peer: isTutor ? { id: b.student_id, name: b.student_name } : { id: b.tutor_id, name: b.tutor_name },
    can_join: !blocked, reason: blocked,
  };
}

// STUN finds each browser's public address. A TURN relay (optional, set in the
// environment) is needed when a network blocks direct connections.
function iceServers() {
  const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (process.env.TURN_URLS) {
    list.push({ urls: process.env.TURN_URLS.split(',').map((u) => u.trim()), username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  }
  return list;
}

// GET /api/calls/:bookingId  - can I join, who with, and the ICE servers to use
router.get('/:bookingId', requireAuth, async (req, res) => {
  const call = await getCall(id(req.params.bookingId), req.user);
  res.json({ ...call, ice_servers: call.can_join ? iceServers() : [] });
});

module.exports = { router, getCall };
