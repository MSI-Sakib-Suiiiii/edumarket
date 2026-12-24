// Video tutoring room (WebRTC). The server checks access and relays the
// offer, answer and ICE candidates over Socket.io; audio and video go directly
// between the two browsers.
//
// Who calls whom: whoever is already in the room sends the offer when the other
// person joins. Screen sharing swaps the outgoing video track in place
// (replaceTrack), so it never needs a new offer.
import { api, renderLayout, requireLogin, connectSocket, qs, h, icon, toDate, fmtDateTime, fmtTime } from '../core.js';

requireLogin();
renderLayout('');

const I = {
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M5 11a7 7 0 0 0 14 0 M12 18v3',
  micOff: 'M3 3l18 18 M9 9v3a3 3 0 0 0 5.1 2.1 M15 9.3V6a3 3 0 0 0-5.7-1.3 M19 11a7 7 0 0 1-1.2 3.9 M5 11a7 7 0 0 0 10.6 6 M12 18v3',
  cam: 'M3 7h12v10H3z M15 10.5l6-3.5v10l-6-3.5',
  camOff: 'M3 3l18 18 M15 10.5l6-3.5v10l-6-3.5 M9 7h6v6 M3 7v10h12',
  screen: 'M3 4h18v12H3z M8 20h8 M12 16v4',
  leave: 'M4 15.5c4.8-4.2 11.2-4.2 16 0l-2.2 2.3-3-1.2v-2.4a9 9 0 0 0-5.6 0v2.4l-3 1.2z',
};

const $ = (id) => document.getElementById(id);
const root = $('call-root');
const bookingId = Number(qs('booking'));
const initials = (n) => (n || '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();

let call;
let socket;
let pc = null;
let local = null; // MediaStream from the camera and microphone
let micTrack = null;
let camTrack = null;
let screenTrack = null;
let remoteStream = null;
let pendingCandidates = [];
let joined = false;
let clockOffset = 0; // server time minus browser time, in ms
let timer = null;

function setStatus(text, tone = 'gray') {
  const dot = { gray: 'bg-gray-400', green: 'bg-green-500', amber: 'bg-amber-500', red: 'bg-red-600' }[tone];
  $('call-status').innerHTML = `<span class="w-2 h-2 rounded-full ${dot}"></span> ${h(text)}`;
}

function notice(title, body, actions = '') {
  root.innerHTML = `<div class="panel p-10 text-center max-w-xl mx-auto">
    <h2 class="text-lg font-semibold">${h(title)}</h2>
    <p class="text-sm text-muted mt-2">${body}</p>
    <div class="mt-6 flex justify-center gap-2 flex-wrap">${actions || '<a class="btn" href="/dashboard.html">Back to dashboard</a>'}</div>
  </div>`;
}

const backLink = () => `<a class="btn" href="/dashboard.html#${call?.role === 'tutor' ? 'tutoring' : 'bookings'}">Back to my sessions</a>`;

// ------------------------------------------------------------ load
try {
  call = await api(`/calls/${bookingId}`);
} catch (err) {
  $('call-title').textContent = 'Session not found';
  notice('Session not found', h(err.message));
  throw err;
}
clockOffset = toDate(call.server_now) - Date.now();
$('call-title').textContent = `${call.course_code} · ${call.course_title}`;
$('call-sub').textContent = `${call.role === 'tutor' ? 'Tutoring' : 'With your tutor'} ${call.peer.name} · ${fmtDateTime(call.start_time)} to ${fmtTime(call.end_time)}`;

if (!call.can_join) {
  const opensIn = toDate(call.opens_at) - (Date.now() + clockOffset);
  notice('The video room is not open', `${h(call.reason)}${opensIn > 0 ? `<br>It opens at <strong>${fmtDateTime(call.opens_at)}</strong>. This page opens the room by itself then.` : ''}`, backLink());
  if (opensIn > 0 && opensIn < 24 * 3600 * 1000) setTimeout(() => location.reload(), opensIn + 1500);
} else {
  showLobby();
}

// ------------------------------------------------------------ lobby
async function getMedia() {
  const tries = [{ video: { width: 1280, height: 720 }, audio: true }, { audio: true }];
  for (const c of tries) {
    try { return await navigator.mediaDevices.getUserMedia(c); } catch { /* try the next option */ }
  }
  return null;
}

async function showLobby() {
  root.innerHTML = `
    <div class="grid lg:grid-cols-[1fr_320px] gap-5">
      <div class="relative aspect-video bg-gray-900 rounded-xl overflow-hidden">
        <video id="preview" class="w-full h-full object-cover -scale-x-100" autoplay playsinline muted></video>
        <div id="preview-off" class="hidden absolute inset-0 grid place-items-center text-gray-300 text-sm">Camera is off or not available</div>
      </div>
      <div class="panel p-6 flex flex-col">
        <h2 class="font-semibold">Ready to join?</h2>
        <p class="text-sm text-muted mt-1">Check your camera and microphone. ${h(call.peer.name)} sees you once you join.</p>
        <div id="media-note" class="text-sm mt-4"></div>
        <button id="join" class="btn btn-primary btn-lg w-full mt-auto" disabled>Join session</button>
        <p class="text-[11px] text-muted mt-3">Video goes directly between your browsers. EduMarket does not record or store calls.</p>
      </div>
    </div>`;
  local = await getMedia();
  micTrack = local?.getAudioTracks()[0] || null;
  camTrack = local?.getVideoTracks()[0] || null;
  if (camTrack) $('preview').srcObject = local; else $('preview-off').classList.remove('hidden');
  $('media-note').innerHTML = [
    micTrack ? '✓ Microphone works' : '<span class="text-red-600">No microphone. Allow access in the browser to talk.</span>',
    camTrack ? '✓ Camera works' : '<span class="text-amber-700">No camera. You can still join and listen.</span>',
  ].join('<br>');
  $('join').disabled = false;
  $('join').onclick = join;
}

// ------------------------------------------------------------ in the call
function stageHtml() {
  const btn = (id, d, label, look = 'bg-white border-gray-200 hover:bg-gray-50') => `<button id="${id}" class="w-12 h-12 rounded-full grid place-items-center border ${look}" title="${label}" aria-label="${label}">${icon(d, 'w-5 h-5')}</button>`;
  return `
    <div class="relative aspect-video bg-gray-900 rounded-xl overflow-hidden mx-auto" style="width: min(100%, calc((100vh - 270px) * 16 / 9))">
      <video id="remote" class="w-full h-full object-contain" autoplay playsinline></video>
      <div id="waiting" class="absolute inset-0 grid place-items-center text-center text-gray-200">
        <div><span class="mx-auto w-20 h-20 rounded-full bg-gray-700 grid place-items-center text-2xl font-semibold">${h(initials(call.peer.name))}</span>
          <p id="waiting-text" class="mt-4 text-sm">Waiting for ${h(call.peer.name)} to join…</p></div>
      </div>
      <span id="peer-muted" class="hidden absolute top-3 left-3 chip bg-black/60 text-white border-0">${icon(I.micOff, 'w-4 h-4')} ${h(call.peer.name.split(' ')[0])} is muted</span>
      <div class="absolute bottom-3 right-3 w-1/4 min-w-[120px] aspect-video bg-gray-800 rounded-lg overflow-hidden border border-white/30">
        <video id="self" class="w-full h-full object-cover" autoplay playsinline muted></video>
        <span id="self-off" class="hidden absolute inset-0 grid place-items-center text-[11px] text-gray-300">Camera off</span>
      </div>
    </div>
    <div class="mt-4 flex justify-center gap-3">
      ${btn('t-mic', I.mic, 'Mute microphone')}
      ${btn('t-cam', I.cam, 'Turn camera off')}
      ${btn('t-screen', I.screen, 'Share your screen')}
      ${btn('t-leave', I.leave, 'Leave the session', 'bg-red-600 border-red-600 text-white hover:bg-red-700')}
    </div>`;
}

async function join() {
  $('join').disabled = true;
  socket = await connectSocket();
  if (!socket) { setStatus('Offline', 'red'); return; }
  bindSocket();
  socket.emit('call:join', { bookingId }, (res) => {
    if (!res?.ok) { notice('Could not join', h(res?.error || 'Please try again.'), backLink()); return; }
    joined = true;
    root.innerHTML = stageHtml();
    bindControls();
    paintSelf();
    startTimer();
    setStatus(res.peerPresent ? 'Connecting…' : 'Waiting', 'amber');
    // If the other person is already here, they send the offer.
  });
}

function bindSocket() {
  if (socket.callBound) return;
  socket.callBound = true;
  socket.on('call:peer-joined', () => { if (joined) makeOffer(); });
  socket.on('call:peer-left', () => {
    resetPeer();
    showWaiting(`${call.peer.name} left the session.`);
    setStatus('Waiting', 'amber');
  });
  socket.on('call:replaced', () => {
    joined = false;
    resetPeer();
    stopMedia();
    notice('You joined from another tab', 'This session is open in another tab or window, so it was closed here.', backLink());
    setStatus('Not connected');
  });
  socket.on('call:signal', onSignal);
  // After a dropped connection, join the room again.
  socket.on('connect', () => {
    if (!joined) return;
    socket.emit('call:join', { bookingId }, (res) => { if (!res?.ok) notice('Disconnected', h(res?.error || ''), backLink()); });
  });
}

function newPeer() {
  resetPeer();
  pc = new RTCPeerConnection({ iceServers: call.ice_servers });
  remoteStream = new MediaStream();
  $('remote').srcObject = remoteStream;
  pc.onicecandidate = (e) => { if (e.candidate) socket.emit('call:signal', { bookingId, candidate: e.candidate }); };
  pc.ontrack = (e) => {
    remoteStream.addTrack(e.track);
    $('waiting').classList.add('hidden');
  };
  pc.onconnectionstatechange = () => {
    const s = pc?.connectionState;
    if (s === 'connected') { setStatus('Connected', 'green'); sendState(); }
    if (s === 'connecting') setStatus('Connecting…', 'amber');
    if (s === 'failed') { setStatus('Connection failed', 'red'); showWaiting('Could not connect. Your network may block direct calls. Try another network or rejoin.'); }
  };
  return pc;
}

// One audio and one video transceiver, sending our tracks (or nothing) both ways.
function attachTracks() {
  for (const kind of ['audio', 'video']) {
    let t = pc.getTransceivers().find((x) => x.receiver.track.kind === kind);
    if (!t) t = pc.addTransceiver(kind, { direction: 'sendrecv' });
    t.direction = 'sendrecv';
    t.sender.replaceTrack(kind === 'audio' ? micTrack : screenTrack || camTrack);
  }
}

async function makeOffer() {
  newPeer();
  attachTracks();
  await pc.setLocalDescription(await pc.createOffer());
  socket.emit('call:signal', { bookingId, description: pc.localDescription });
  setStatus('Connecting…', 'amber');
}

async function onSignal({ description, candidate, state }) {
  if (!joined) return;
  if (state) { $('peer-muted')?.classList.toggle('hidden', state.mic !== false); return; }
  if (description?.type === 'offer') {
    newPeer();
    await pc.setRemoteDescription(description);
    attachTracks();
    await pc.setLocalDescription(await pc.createAnswer());
    socket.emit('call:signal', { bookingId, description: pc.localDescription });
    await flushCandidates();
  } else if (description?.type === 'answer' && pc) {
    await pc.setRemoteDescription(description);
    await flushCandidates();
  } else if (candidate) {
    if (pc?.remoteDescription) await pc.addIceCandidate(candidate).catch(() => {});
    else pendingCandidates.push(candidate);
  }
}

async function flushCandidates() {
  const list = pendingCandidates;
  pendingCandidates = [];
  for (const c of list) await pc.addIceCandidate(c).catch(() => {});
}

function resetPeer() {
  if (pc) { pc.onicecandidate = pc.ontrack = pc.onconnectionstatechange = null; pc.close(); }
  pc = null;
  pendingCandidates = [];
}

function showWaiting(text) {
  const w = $('waiting');
  if (!w) return;
  $('waiting-text').textContent = text;
  w.classList.remove('hidden');
  $('peer-muted').classList.add('hidden');
}

// Tell the other side when our microphone is muted.
const sendState = () => socket?.emit('call:signal', { bookingId, state: { mic: !!micTrack?.enabled } });

// ------------------------------------------------------------ controls
function paintSelf() {
  const video = screenTrack || (camTrack?.enabled ? camTrack : null);
  $('self').srcObject = video ? new MediaStream([video]) : null;
  $('self').classList.toggle('-scale-x-100', !screenTrack); // mirror the camera, not the screen
  $('self-off').classList.toggle('hidden', !!video);
  const toggle = (id, on, d, offD, labelOn, labelOff) => {
    const b = $(id);
    b.innerHTML = icon(on ? d : offD, 'w-5 h-5');
    b.title = on ? labelOn : labelOff;
    b.setAttribute('aria-label', b.title);
    b.classList.toggle('bg-gray-200', !on);
  };
  toggle('t-mic', !!micTrack?.enabled, I.mic, I.micOff, 'Mute microphone', 'Unmute microphone');
  toggle('t-cam', !!camTrack?.enabled, I.cam, I.camOff, 'Turn camera off', 'Turn camera on');
  $('t-mic').disabled = !micTrack;
  $('t-cam').disabled = !camTrack;
  $('t-screen').classList.toggle('bg-brand-light', !!screenTrack);
  $('t-screen').title = screenTrack ? 'Stop sharing' : 'Share your screen';
}

function bindControls() {
  $('t-mic').onclick = () => { if (micTrack) { micTrack.enabled = !micTrack.enabled; paintSelf(); sendState(); } };
  $('t-cam').onclick = () => { if (camTrack) { camTrack.enabled = !camTrack.enabled; paintSelf(); } };
  $('t-screen').onclick = () => (screenTrack ? stopShare() : startShare());
  $('t-leave').onclick = leave;
  if (!navigator.mediaDevices?.getDisplayMedia) $('t-screen').classList.add('hidden'); // phones
}

async function startShare() {
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: true });
    screenTrack = s.getVideoTracks()[0];
    screenTrack.onended = stopShare; // the browser's own "Stop sharing" button
    await videoSender()?.replaceTrack(screenTrack);
    paintSelf();
  } catch { /* the user cancelled the picker */ }
}

async function stopShare() {
  screenTrack?.stop();
  screenTrack = null;
  await videoSender()?.replaceTrack(camTrack);
  paintSelf();
}

const videoSender = () => pc?.getTransceivers().find((t) => t.receiver.track.kind === 'video')?.sender;

function stopMedia() {
  [micTrack, camTrack, screenTrack].forEach((t) => t?.stop());
  clearInterval(timer);
}

function leave() {
  joined = false;
  socket.emit('call:leave');
  resetPeer();
  stopMedia();
  $('call-timer').classList.add('hidden');
  setStatus('Not connected');
  notice('You left the session', call.role === 'tutor'
    ? 'When the session is over, mark it complete in your dashboard so the student can rate it.'
    : 'You can rejoin while the room is open.',
  `<a class="btn btn-primary" href="/call.html?booking=${bookingId}">Rejoin</a>${backLink()}`);
}

function startTimer() {
  const el = $('call-timer');
  el.classList.remove('hidden');
  const tick = () => {
    const left = toDate(call.end_time) - (Date.now() + clockOffset);
    const m = Math.floor(Math.abs(left) / 60000);
    const s = String(Math.floor((Math.abs(left) % 60000) / 1000)).padStart(2, '0');
    el.textContent = left > 0 ? `Ends in ${m}:${s}` : `Over time by ${m}:${s}`;
    el.classList.toggle('text-red-600', left < 5 * 60000);
  };
  tick();
  timer = setInterval(tick, 1000);
}

window.addEventListener('beforeunload', () => { if (joined) socket?.emit('call:leave'); });
