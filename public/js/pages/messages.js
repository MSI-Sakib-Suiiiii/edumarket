import { api, renderLayout, requireLogin, connectSocket, refreshNotifications, h, timeAgo, fmtTime, fmtDate, toDate, toast, qs } from '../core.js';

const me = requireLogin();
renderLayout('messages');

const listEl = document.getElementById('conv-list');
const pane = document.getElementById('chat-pane');
const live = document.getElementById('live-dot');
let convs = [];
let active = null;
let socket = null;
let typingTimer = null;
let lastTypingSent = 0;

const initials = (n) => n.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
const avatarTone = (idNum) => ['bg-highlight', 'bg-sky', 'bg-mint', 'bg-peach', 'bg-lilac'][idNum % 5];

async function loadConvs() {
  convs = await api('/chat');
  renderConvs();
}

function renderConvs() {
  listEl.innerHTML = convs.length ? convs.map((c) => `
    <button class="w-full text-left px-4 py-3 border-b border-ink/15 flex gap-3 items-start hover:bg-highlight/20 ${active?.id === c.id ? 'bg-highlight/40' : ''}" data-conv="${c.id}">
      <span class="w-10 h-10 shrink-0 rounded-full border-2 border-ink grid place-items-center font-bold text-sm ${avatarTone(c.other_id)}">${h(initials(c.other_name))}</span>
      <span class="flex-1 min-w-0">
        <span class="flex items-center justify-between gap-2"><span class="font-semibold truncate">${h(c.other_name)}</span><span class="font-mono text-[10px] text-muted shrink-0">${timeAgo(c.last_message_at)}</span></span>
        ${c.listing_title ? `<span class="block font-mono text-[11px] text-chalk truncate">re: ${h(c.listing_title)}</span>` : ''}
        <span class="flex items-center gap-2"><span class="block text-sm text-muted truncate flex-1">${h(c.last_body || 'No messages yet')}</span>
        ${c.unread ? `<span class="bg-coral text-white text-[10px] font-bold rounded-full px-1.5 border-2 border-ink">${c.unread}</span>` : ''}</span>
      </span>
    </button>`).join('') : '<p class="p-4 text-sm text-muted">No conversations yet.</p>';
}

function bubble(m) {
  const mine = m.sender_id === me.id;
  return `<div class="bubble ${mine ? 'bubble-me' : 'bubble-them'}" data-mid="${m.id}">${h(m.body).replace(/\n/g, '<br>')}
    <div class="font-mono text-[10px] mt-1 ${mine ? 'text-ink/60 text-right' : 'text-muted'}">${fmtTime(m.created_at)}</div></div>`;
}

function withDays(messages) {
  let last = '';
  return messages.map((m) => {
    const d = toDate(m.created_at).toDateString();
    const sep = d !== last ? `<div class="self-center font-mono text-[10px] uppercase tracking-widest text-muted my-2 bg-paper px-2 border border-ink/20 rounded">${fmtDate(m.created_at)}</div>` : '';
    last = d;
    return sep + bubble(m);
  }).join('');
}

async function openConv(convId) {
  let c = convs.find((x) => x.id === convId);
  if (!c) { await loadConvs(); c = convs.find((x) => x.id === convId); }
  if (!c) { toast('Conversation not found', 'error'); return; }
  active = c;
  history.replaceState(null, '', `/messages.html?c=${c.id}`);
  pane.innerHTML = `
    <header class="px-4 py-3 border-b-2 border-ink bg-card flex items-center gap-3">
      <span class="w-10 h-10 rounded-full border-2 border-ink grid place-items-center font-bold text-sm ${avatarTone(c.other_id)}">${h(initials(c.other_name))}</span>
      <div class="min-w-0 flex-1">
        <a href="/user.html?id=${c.other_id}" class="font-semibold hover:underline">${h(c.other_name)}</a>
        ${c.other_id_status === 'verified' ? '<span class="verified-stamp ml-1">✓ ID</span>' : ''}
        ${c.listing_id ? `<a href="/listing.html?id=${c.listing_id}" class="block font-mono text-[11px] text-chalk truncate hover:underline">re: ${h(c.listing_title || 'listing')}</a>` : ''}
      </div>
    </header>
    <div id="msgs" class="flex-1 overflow-y-auto p-4 flex flex-col gap-2"><div class="skeleton h-10 w-1/2"></div></div>
    <div id="typing" class="px-4 h-5 text-xs font-mono text-muted"></div>
    <form id="send-form" class="p-3 border-t-2 border-ink bg-card flex gap-2">
      <label for="msg-input" class="sr-only">Message</label>
      <textarea id="msg-input" name="body" rows="1" class="input resize-none" placeholder="Write a message. Meet in public places on campus." maxlength="1000" required></textarea>
      <button class="btn btn-primary">Send</button>
    </form>`;
  const msgs = await api(`/chat/${c.id}/messages`);
  const box = document.getElementById('msgs');
  box.innerHTML = msgs.length ? withDays(msgs) : '<p class="self-center text-sm text-muted mt-8">Say hello. Ask about condition, price or a meetup spot.</p>';
  box.scrollTop = box.scrollHeight;
  c.unread = 0;
  renderConvs();
  refreshNotifications();

  const form = document.getElementById('send-form');
  const input = form.body;
  input.focus();
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
  });
  input.addEventListener('input', () => {
    if (socket && Date.now() - lastTypingSent > 2000) {
      socket.emit('chat:typing', { conversationId: c.id });
      lastTypingSent = Date.now();
    }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = input.value.trim();
    if (!body) return;
    input.value = '';
    try {
      if (socket?.connected) {
        const res = await new Promise((resolve) => socket.timeout(5000).emit('chat:send', { conversationId: c.id, body }, (err, r) => resolve(err ? { ok: false, error: 'Timed out' } : r)));
        if (!res.ok) throw new Error(res.error);
      } else {
        appendMessage(await api(`/chat/${c.id}/messages`, { method: 'POST', body: { body } }));
      }
    } catch (err) {
      input.value = body;
      toast(err.message, 'error');
    }
  });
}

function appendMessage(m) {
  if (active && m.conversation_id === active.id) {
    const box = document.getElementById('msgs');
    if (box.querySelector(`[data-mid="${m.id}"]`)) return;
    if (!box.querySelector('[data-mid]')) box.innerHTML = '';
    box.insertAdjacentHTML('beforeend', bubble(m));
    box.scrollTop = box.scrollHeight;
    document.getElementById('typing').textContent = '';
    if (m.sender_id !== me.id) api(`/chat/${active.id}/messages`).catch(() => {}); // mark read
  }
  const c = convs.find((x) => x.id === m.conversation_id);
  if (c) {
    c.last_body = m.body;
    c.last_message_at = m.created_at;
    if (m.sender_id !== me.id && active?.id !== c.id) c.unread = (c.unread || 0) + 1;
    convs = [c, ...convs.filter((x) => x !== c)];
    renderConvs();
  } else {
    loadConvs();
  }
}

listEl.addEventListener('click', (e) => {
  const b = e.target.closest('[data-conv]');
  if (b) openConv(Number(b.dataset.conv));
});

await loadConvs();
const start = Number(qs('c'));
if (start) openConv(start);
else if (convs.length && window.matchMedia('(min-width: 768px)').matches) openConv(convs[0].id);

socket = await connectSocket();
if (socket) {
  const paint = (on) => {
    live.innerHTML = on ? '<span class="w-2 h-2 rounded-full bg-chalk"></span> Live' : '<span class="w-2 h-2 rounded-full bg-coral"></span> Offline, using refresh';
    live.classList.toggle('bg-mint', on);
  };
  paint(socket.connected);
  socket.on('connect', () => paint(true));
  socket.on('disconnect', () => paint(false));
  socket.on('chat:message', appendMessage);
  socket.on('chat:typing', (t) => {
    if (active?.id !== t.conversationId) return;
    const el = document.getElementById('typing');
    el.textContent = `${t.name.split(' ')[0]} is typing…`;
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => { el.textContent = ''; }, 3000);
  });
} else {
  live.innerHTML = '<span class="w-2 h-2 rounded-full bg-coral"></span> Offline';
}
