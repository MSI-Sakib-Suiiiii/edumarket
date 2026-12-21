// Messenger: direct chats and group chats (admins create groups, for example to settle a dispute).
import {
  api, renderLayout, requireLogin, needsVerification, connectSocket, refreshNotifications, modal,
  h, timeAgo, fmtTime, fmtDate, toDate, toast, qs, icon, ICONS,
} from '../core.js';

const me = requireLogin();
const amAdmin = me.role === 'admin';
renderLayout('messages');

const listEl = document.getElementById('conv-list');
const pane = document.getElementById('chat-pane');
const live = document.getElementById('live-dot');
let convs = [];
let active = null; // conversation detail: { id, type, title, members, closed_at, ... }
let socket = null;
let typingTimer = null;
let lastTypingSent = 0;

const initials = (n) => (n || '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
const avatarTone = (n) => ['bg-amber-100', 'bg-blue-100', 'bg-green-100', 'bg-orange-100', 'bg-violet-100'][(n || 0) % 5];
const adminBadge = '<span class="ml-1 inline-flex items-center px-1.5 rounded bg-brand text-white text-[10px] font-semibold align-middle">Admin</span>';
const groupIcon = 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1 M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M22 19v-1a4 4 0 0 0-3-3.9 M16 4.1a3 3 0 0 1 0 5.8';

function avatar(c, size = 'w-10 h-10') {
  if (c.type === 'group') return `<span class="${size} shrink-0 rounded-full bg-brand-light text-brand grid place-items-center">${icon(groupIcon, 'w-5 h-5')}</span>`;
  const name = c.other_name || c.other?.name;
  const role = c.other_role || c.other?.role;
  return `<span class="${size} shrink-0 rounded-full grid place-items-center font-semibold text-sm ${role === 'admin' ? 'bg-brand text-white' : avatarTone(c.other_id || c.other?.id)}">${h(initials(name))}</span>`;
}

// ------------------------------------------------------------ list
async function loadConvs() {
  convs = await api('/chat');
  renderConvs();
}

function renderConvs() {
  const note = needsVerification(me)
    ? '<p class="px-4 py-3 text-xs bg-amber-50 border-b border-amber-200 text-amber-900">Messages from the admin appear here. You can chat with other students after your ID is verified.</p>' : '';
  listEl.innerHTML = note + (convs.length ? convs.map((c) => `
    <button class="w-full text-left px-4 py-3 border-b border-gray-100 flex gap-3 items-start hover:bg-gray-50 ${active?.id === c.id ? 'bg-brand-light' : ''}" data-conv="${c.id}">
      ${avatar(c)}
      <span class="flex-1 min-w-0">
        <span class="flex items-center justify-between gap-2">
          <span class="flex items-center min-w-0"><span class="font-medium truncate">${h(c.type === 'group' ? c.title : c.other_name)}</span>${c.type === 'direct' && c.other_role === 'admin' ? `<span class="shrink-0">${adminBadge}</span>` : ''}</span>
          <span class="text-[10px] text-muted shrink-0">${timeAgo(c.last_message_at)}</span>
        </span>
        ${c.type === 'group' ? `<span class="block text-[11px] text-muted">${c.member_count} people${c.closed_at ? ' · closed' : ''}</span>`
          : c.listing_title ? `<span class="block text-[11px] text-brand truncate">re: ${h(c.listing_title)}</span>` : ''}
        <span class="flex items-center gap-2"><span class="block text-sm text-muted truncate flex-1">${h(c.last_body || 'No messages yet')}</span>
        ${c.unread ? `<span class="bg-red-600 text-white text-[10px] font-bold rounded-full px-1.5">${c.unread}</span>` : ''}</span>
      </span>
    </button>`).join('') : '<p class="p-4 text-sm text-muted">No conversations yet.</p>');
}

// --------------------------------------------------------- messages
function bubble(m) {
  if (m.kind === 'system') {
    return `<div class="self-center max-w-[85%] text-center text-xs text-muted bg-white border border-gray-200 rounded-full px-3 py-1" data-mid="${m.id}">${h(m.body)}</div>`;
  }
  const mine = m.sender_id === me.id;
  const showName = !mine && (active?.type === 'group' || m.sender_role === 'admin');
  return `<div class="flex flex-col ${mine ? 'items-end' : 'items-start'}" data-mid="${m.id}">
    ${showName ? `<span class="text-[11px] text-muted mb-0.5 ml-1">${h(m.sender_name)}${m.sender_role === 'admin' ? adminBadge : ''}</span>` : ''}
    <div class="bubble ${mine ? 'bubble-me' : 'bubble-them'} ${!mine && m.sender_role === 'admin' ? 'ring-1 ring-brand/30' : ''}">${h(m.body).replace(/\n/g, '<br>')}
      <div class="text-[10px] mt-1 ${mine ? 'text-white/70 text-right' : 'text-muted'}">${fmtTime(m.created_at)}</div></div>
  </div>`;
}

let lastDay = '';
function withDays(messages) {
  lastDay = '';
  return messages.map(daySeparator).join('');
}
function daySeparator(m) {
  const d = toDate(m.created_at).toDateString();
  const sep = d !== lastDay ? `<div class="self-center text-[10px] text-muted my-2">${fmtDate(m.created_at)}</div>` : '';
  lastDay = d;
  return sep + bubble(m);
}

// ----------------------------------------------------------- header
function headerHtml(c) {
  if (c.type === 'direct') {
    const o = c.other || {};
    return `
      ${avatar(c)}
      <div class="min-w-0 flex-1">
        ${o.role === 'admin' ? `<span class="font-semibold">${h(o.name)}</span>${adminBadge}<span class="block text-[11px] text-muted">Official message from EduMarket</span>`
          : `<a href="/user.html?id=${o.id}" class="font-semibold hover:underline">${h(o.name)}</a>${o.id_status === 'verified' ? '<span class="verified-stamp ml-1">✓ ID</span>' : ''}`}
        ${c.listing_id ? `<a href="/listing.html?id=${c.listing_id}" class="block text-[11px] text-brand truncate hover:underline">re: ${h(c.listing_title || 'listing')}</a>` : ''}
      </div>`;
  }
  return `
    ${avatar(c)}
    <div class="min-w-0 flex-1">
      <div class="font-semibold truncate">${h(c.title)} ${c.closed_at ? '<span class="status bg-gray-100 text-gray-600 align-middle">closed</span>' : ''}</div>
      <div class="mt-1 flex flex-wrap gap-1">${c.members.map((m) => `
        <span class="inline-flex items-center gap-1 text-[11px] bg-gray-100 rounded-full pl-2 pr-${amAdmin && m.id !== me.id ? '1' : '2'} py-0.5">
          ${h(m.id === me.id ? 'You' : m.name)}${m.role === 'admin' ? ' · admin' : ''}
          ${amAdmin && m.id !== me.id ? `<button class="w-4 h-4 grid place-items-center rounded-full hover:bg-gray-300" data-remove="${m.id}" title="Remove ${h(m.name)}" aria-label="Remove ${h(m.name)}">×</button>` : ''}
        </span>`).join('')}</div>
    </div>
    ${amAdmin ? `<div class="flex gap-1 shrink-0">
      <button class="btn btn-sm" data-add title="Add a person">${icon(ICONS.plus, 'w-4 h-4')} Add</button>
      <button class="btn btn-sm" data-close>${c.closed_at ? 'Reopen' : 'Close chat'}</button>
    </div>` : ''}`;
}

function composerHtml(c) {
  if (c.closed_at) return '<div class="p-3 border-t border-gray-200 bg-white text-sm text-muted text-center">This chat was closed by the admin and is read-only.</div>';
  return `<form id="send-form" class="p-3 border-t border-gray-200 bg-white flex gap-2">
      <label for="msg-input" class="sr-only">Message</label>
      <textarea id="msg-input" name="body" rows="1" class="input resize-none" placeholder="${c.type === 'group' ? 'Write to everyone in this chat' : c.other?.role === 'admin' ? 'Reply to the admin' : 'Write a message. Meet in public places on campus.'}" maxlength="1000" required></textarea>
      <button class="btn btn-primary">Send</button>
    </form>`;
}

// -------------------------------------------------------- open chat
async function openConv(convId) {
  let c;
  try { c = await api(`/chat/${convId}`); } catch (err) { toast(err.message, 'error'); return; }
  active = c;
  history.replaceState(null, '', `/messages.html?c=${c.id}`);
  pane.innerHTML = `
    <header class="px-4 py-3 border-b border-gray-200 bg-white flex items-start gap-3" id="chat-head">${headerHtml(c)}</header>
    <div id="msgs" class="flex-1 overflow-y-auto p-4 flex flex-col gap-2"><div class="skeleton h-10 w-1/2"></div></div>
    <div id="typing" class="px-4 h-5 text-xs text-muted"></div>
    <div id="composer">${composerHtml(c)}</div>`;
  const msgs = await api(`/chat/${c.id}/messages`);
  const box = document.getElementById('msgs');
  box.innerHTML = msgs.length ? withDays(msgs) : '<p class="self-center text-sm text-muted mt-8">No messages yet. Say hello.</p>';
  box.scrollTop = box.scrollHeight;
  const item = convs.find((x) => x.id === c.id);
  if (item) item.unread = 0;
  renderConvs();
  refreshNotifications();
  bindComposer();
}

async function refreshActive() {
  if (!active) return;
  try {
    active = await api(`/chat/${active.id}`);
    document.getElementById('chat-head').innerHTML = headerHtml(active);
    document.getElementById('composer').innerHTML = composerHtml(active);
    bindComposer();
  } catch { // removed from the chat
    active = null;
    pane.innerHTML = '<div class="flex-1 grid place-items-center p-8 text-center text-muted">You are no longer in this chat.</div>';
  }
}

function bindComposer() {
  const form = document.getElementById('send-form');
  if (!form) return;
  const input = form.body;
  input.focus();
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
  });
  input.addEventListener('input', () => {
    if (socket && Date.now() - lastTypingSent > 2000) {
      socket.emit('chat:typing', { conversationId: active.id });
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
        const res = await new Promise((resolve) => socket.timeout(5000).emit('chat:send', { conversationId: active.id, body }, (err, r) => resolve(err ? { ok: false, error: 'Timed out' } : r)));
        if (!res.ok) throw new Error(res.error);
      } else {
        appendMessage(await api(`/chat/${active.id}/messages`, { method: 'POST', body: { body } }));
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
    if (!box.querySelector('[data-mid]')) { box.innerHTML = ''; lastDay = ''; }
    box.insertAdjacentHTML('beforeend', daySeparator(m));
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

// ------------------------------------------------- admin: people picker
function pickPeople({ title, multiple, withName }) {
  return new Promise((resolve) => {
    const chosen = new Map();
    const m = modal(title, `
      <form class="space-y-4">
        ${withName ? '<div><label class="label" for="g-name">Group name</label><input id="g-name" name="title" class="input" required minlength="3" maxlength="150" placeholder="e.g. Meetup problem: order #12"></div>' : ''}
        <div><label class="label" for="p-q">Find a person</label><input id="p-q" class="input" placeholder="Name, email or student ID" autocomplete="off"></div>
        <div id="p-results" class="max-h-56 overflow-y-auto divide-y divide-gray-100 border border-gray-200 rounded-md"></div>
        ${multiple ? '<div id="p-chosen" class="flex flex-wrap gap-1"></div>' : ''}
        ${multiple ? '<button class="btn btn-primary w-full">Create group</button>' : ''}
      </form>`);
    const results = m.body.querySelector('#p-results');
    const paintChosen = () => {
      const box = m.body.querySelector('#p-chosen');
      if (box) box.innerHTML = [...chosen.values()].map((u) => `<span class="chip">${h(u.name)} <button type="button" data-unpick="${u.id}">×</button></span>`).join('') || '<span class="text-xs text-muted">Nobody added yet.</span>';
    };
    const search = async (q) => {
      const { items } = await api(`/admin/users?q=${encodeURIComponent(q)}&per_page=8`);
      results.innerHTML = items.filter((u) => u.id !== me.id && u.status === 'active').map((u) => `
        <button type="button" class="w-full text-left px-3 py-2 hover:bg-gray-50 flex items-center justify-between gap-2" data-pick="${u.id}" data-name="${h(u.name)}">
          <span><span class="font-medium">${h(u.name)}</span>${u.role === 'admin' ? adminBadge : ''}<span class="block text-xs text-muted">${h(u.email)}</span></span>
          <span class="text-xs text-brand">${multiple ? 'Add' : 'Choose'}</span>
        </button>`).join('') || '<p class="p-3 text-sm text-muted">No matches.</p>';
    };
    let t;
    m.body.querySelector('#p-q').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => search(e.target.value), 250); });
    search('');
    paintChosen();
    m.body.addEventListener('click', (e) => {
      const p = e.target.closest('[data-pick]');
      const u = e.target.closest('[data-unpick]');
      if (p) {
        const person = { id: Number(p.dataset.pick), name: p.dataset.name };
        if (!multiple) { m.close(); resolve([person]); return; }
        chosen.set(person.id, person);
        paintChosen();
      }
      if (u) { chosen.delete(Number(u.dataset.unpick)); paintChosen(); }
    });
    m.body.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!chosen.size) { toast('Add at least one person.', 'error'); return; }
      m.close();
      resolve({ title: e.target.title?.value, people: [...chosen.values()] });
    });
  });
}

pane.addEventListener('click', async (e) => {
  if (!amAdmin || !active) return;
  const rm = e.target.closest('[data-remove]');
  try {
    if (rm) {
      const member = active.members.find((x) => x.id === Number(rm.dataset.remove));
      if (!confirm(`Remove ${member?.name} from this chat?`)) return;
      await api(`/chat/${active.id}/members/${rm.dataset.remove}`, { method: 'DELETE' });
      await refreshActive();
    } else if (e.target.closest('[data-add]')) {
      const [person] = await pickPeople({ title: 'Add a person to this chat', multiple: false });
      await api(`/chat/${active.id}/members`, { method: 'POST', body: { user_id: person.id } });
      toast(`${person.name} added`);
      await refreshActive();
    } else if (e.target.closest('[data-close]')) {
      await api(`/chat/${active.id}/close`, { method: 'PUT', body: { closed: !active.closed_at } });
      await refreshActive();
      loadConvs();
    }
  } catch (err) { toast(err.message, 'error'); }
});

if (amAdmin) {
  document.getElementById('new-group').classList.remove('hidden');
  document.getElementById('new-group').addEventListener('click', async () => {
    const { title, people } = await pickPeople({ title: 'New group chat', multiple: true, withName: true });
    try {
      const { id } = await api('/chat/groups', { method: 'POST', body: { title, user_ids: people.map((p) => p.id) } });
      await loadConvs();
      openConv(id);
    } catch (err) { toast(err.message, 'error'); }
  });
}

listEl.addEventListener('click', (e) => {
  const b = e.target.closest('[data-conv]');
  if (b) openConv(Number(b.dataset.conv));
});

// ------------------------------------------------------------ start
await loadConvs();
const start = Number(qs('c'));
if (start) openConv(start);
else if (convs.length && window.matchMedia('(min-width: 768px)').matches) openConv(convs[0].id);

socket = await connectSocket();
if (socket) {
  const paint = (on) => {
    live.innerHTML = on ? '<span class="w-2 h-2 rounded-full bg-green-500"></span> Live' : '<span class="w-2 h-2 rounded-full bg-red-600"></span> Offline, using refresh';
  };
  paint(socket.connected);
  socket.on('connect', () => paint(true));
  socket.on('disconnect', () => paint(false));
  socket.on('chat:message', appendMessage);
  socket.on('chat:update', (u) => {
    loadConvs();
    if (active?.id === u.conversationId) refreshActive();
  });
  socket.on('chat:typing', (t) => {
    if (active?.id !== t.conversationId) return;
    const el = document.getElementById('typing');
    el.textContent = `${t.name.split(' ')[0]} is typing…`;
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => { el.textContent = ''; }, 3000);
  });
} else {
  live.innerHTML = '<span class="w-2 h-2 rounded-full bg-red-600"></span> Offline';
}
