// Shared helpers for every page: API calls, session, cart, header, toasts, cards.

// ------------------------------------------------------------------ API
export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form; // FormData (file uploads)
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`/api${path}`, { method, headers, body: payload });
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json() : await res.text();
  if (!res.ok) {
    if (res.status === 401 && token) clearSession();
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Download a protected file (PDF, invoice) with the auth header.
export async function downloadFile(path, filename) {
  const res = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Download failed');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// -------------------------------------------------------------- session
export const getToken = () => localStorage.getItem('em_token');
export const getUser = () => {
  try { return JSON.parse(localStorage.getItem('em_user')); } catch { return null; }
};
export function setSession(token, user) {
  if (token !== getToken()) clearSavedUserData(); // a new login: drop the previous user's offline copies
  localStorage.setItem('em_token', token);
  localStorage.setItem('em_user', JSON.stringify(user));
}
// Students can only buy, sell, tutor and chat after an admin verifies their ID card.
export const needsVerification = (u = getUser()) => !!u && u.role === 'student' && u.id_status !== 'verified';
export const VERIFY_MESSAGE = {
  pending: 'Your student ID is waiting for admin approval. You can buy and sell once it is verified.',
  rejected: 'Your student ID was not approved. Upload a clear photo again from your dashboard.',
  unverified: 'Upload your student ID card from your dashboard. You can buy and sell once an admin verifies it.',
};
export const verifyMessage = (u = getUser()) => VERIFY_MESSAGE[u?.id_status] || VERIFY_MESSAGE.unverified;
// Every student is a buyer. Selling and tutoring need a seller agreement approved by the admin.
export const isSeller = (u = getUser()) => u?.seller_status === 'approved';

export function clearSession() {
  clearSavedUserData();
  localStorage.removeItem('em_token');
  localStorage.removeItem('em_user');
}
export function requireLogin(role) {
  const user = getUser();
  if (!user || !getToken()) {
    location.href = `/login.html?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`;
    throw new Error('redirect');
  }
  if (role && user.role !== role) {
    location.href = user.role === 'admin' ? '/admin.html' : '/dashboard.html';
    throw new Error('redirect');
  }
  return user;
}

// ----------------------------------------------------------------- cart
const CART_KEY = 'em_cart';
export const cart = {
  items() {
    try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; }
  },
  save(items) {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
    document.querySelectorAll('[data-cart-count]').forEach((el) => {
      const n = cart.count();
      el.textContent = n;
      el.classList.toggle('hidden', n === 0);
    });
  },
  add(listing, qty = 1) {
    const user = getUser();
    if (needsVerification(user)) throw new Error(verifyMessage(user));
    if (user && user.id === listing.seller_id) throw new Error('This is your own listing.');
    const items = cart.items();
    const found = items.find((i) => i.id === listing.id);
    const digital = listing.category === 'notes';
    if (found) {
      if (digital) throw new Error('These notes are already in your cart.');
      found.qty = Math.min(found.qty + qty, listing.stock || 1);
    } else {
      items.push({
        id: listing.id, title: listing.title, price: Number(listing.price), category: listing.category,
        course_code: listing.course_code, seller_id: listing.seller_id, seller_name: listing.seller_name,
        stock: listing.stock, qty: digital ? 1 : qty,
      });
    }
    cart.save(items);
  },
  setQty(id, qty) {
    const items = cart.items().map((i) => (i.id === id ? { ...i, qty: Math.max(1, Math.min(qty, i.stock || 1)) } : i));
    cart.save(items);
  },
  remove(id) { cart.save(cart.items().filter((i) => i.id !== id)); },
  clear() { cart.save([]); },
  count() { return cart.items().reduce((s, i) => s + i.qty, 0); },
  total() { return cart.items().reduce((s, i) => s + i.price * i.qty, 0); },
};

// ------------------------------------------------------------ formatting
export const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (n) => `৳${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
// MySQL "YYYY-MM-DD HH:MM:SS" -> Date (local time)
export const toDate = (s) => (s instanceof Date ? s : new Date(String(s).replace(' ', 'T')));
export const fmtDate = (s) => toDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtTime = (s) => toDate(s).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const fmtDateTime = (s) => `${toDate(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${fmtTime(s)}`;
export function timeAgo(s) {
  const sec = Math.max(1, Math.round((Date.now() - toDate(s).getTime()) / 1000));
  const units = [[31536000, 'y'], [2592000, 'mo'], [604800, 'w'], [86400, 'd'], [3600, 'h'], [60, 'm']];
  for (const [n, u] of units) if (sec >= n) return `${Math.floor(sec / n)}${u} ago`;
  return 'just now';
}
// datetime-local value for an input
export const toInputDateTime = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export const CATEGORY = {
  notes: { label: 'Digital Notes', short: 'Notes', bg: 'bg-amber-50 text-amber-600', hex: '#F59E0B', pattern: '', icon: 'M6 3h9l4 4v14H6z M14 3v5h5 M9 12h7 M9 15.5h7 M9 19h4' },
  textbook: { label: 'Textbooks', short: 'Textbook', bg: 'bg-blue-50 text-blue-600', hex: '#3B82F6', pattern: '', icon: 'M4 5.5C4 4.7 4.7 4 5.5 4H11v16H5.5C4.7 20 4 19.3 4 18.5z M20 5.5c0-.8-.7-1.5-1.5-1.5H13v16h5.5c.8 0 1.5-.7 1.5-1.5z' },
  hardware: { label: 'Lab Hardware', short: 'Hardware', bg: 'bg-green-50 text-green-600', hex: '#10B981', pattern: '', icon: 'M7 7h10v10H7z M9.5 3v4 M14.5 3v4 M9.5 17v4 M14.5 17v4 M3 9.5h4 M3 14.5h4 M17 9.5h4 M17 14.5h4' },
};
export const CONDITION = { new: 'New', like_new: 'Like new', good: 'Good', fair: 'Fair' };

export const icon = (d, cls = 'w-5 h-5') =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
export const ICONS = {
  cart: 'M3 4h2l2.4 10.2a1.5 1.5 0 0 0 1.5 1.1h8.6a1.5 1.5 0 0 0 1.4-1l2.1-6.3H6.2 M9 20.5h.01 M17 20.5h.01',
  bell: 'M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8 M10.3 20a1.9 1.9 0 0 0 3.4 0',
  chat: 'M21 12a8 8 0 0 1-11.8 7L3 21l2-6.2A8 8 0 1 1 21 12z',
  heart: 'M12 20s-7.5-4.6-9.3-9.2C1.5 7.7 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.5 3.2 4.3 6.3C19.5 15.4 12 20 12 20z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20.5 20.5 16 16',
  flag: 'M5 21V4 M5 4h11l-2 4 2 4H5',
  check: 'M4.5 12.5 9.5 17.5 19.5 6.5',
  x: 'M6 6l12 12 M18 6 6 18',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5',
  calendar: 'M4 6.5h16v14H4z M4 10.5h16 M8.5 3.5v4 M15.5 3.5v4',
  download: 'M12 4v11 M7 10.5l5 5 5-5 M4.5 20h15',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  plus: 'M12 5v14 M5 12h14',
  logout: 'M15 4h4v16h-4 M10 16l4-4-4-4 M14 12H4',
  pin: 'M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  menu: 'M4 7h16 M4 12h16 M4 17h16',
  arrow: 'M5 12h14 M13 6l6 6-6 6',
  invoice: 'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6 M9 16h3',
  book: 'M4 5.5C4 4.7 4.7 4 5.5 4H11v16H5.5C4.7 20 4 19.3 4 18.5z M20 5.5c0-.8-.7-1.5-1.5-1.5H13v16h5.5c.8 0 1.5-.7 1.5-1.5z',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  chart: 'M4 20V10 M10 20V4 M16 20v-7 M21 20H3',
  video: 'M3 7h12v10H3z M15 10.5l6-3.5v10l-6-3.5',
  qr: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h2v2h-2z M18 14h2 M14 18h2 M18 18h2v2h-2z M20 14v2',
};

// Replace <span data-icon="name"></span> placeholders in static HTML.
export function fillIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    if (el.dataset.filled) return;
    el.dataset.filled = '1';
    el.innerHTML = icon(ICONS[el.dataset.icon] || '', el.dataset.iconClass || 'w-5 h-5');
  });
}

// Tutoring slot drawn as a ticket stub.
export function slotTicket(s, { action = '' } = {}) {
  const d = toDate(s.start_time);
  const mins = Math.round((toDate(s.end_time) - d) / 60000);
  return `
    <article class="ticket ${s.status === 'open' ? '' : 'opacity-80'}">
      <div class="ticket-stub py-4">
        <span class="text-[10px]">${d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
        <span class="font-semibold text-2xl leading-tight">${d.getDate()}</span>
        <span class="text-[10px]">${d.toLocaleDateString('en-US', { month: 'short' })}</span>
      </div>
      <div class="p-4 flex-1 min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="code-stamp">${h(s.course_code)}</span>
          <span class="chip">${s.mode === 'online' ? 'Online' : 'In person'}</span>
          ${s.status !== 'open' ? statusChip(s.status) : ''}
        </div>
        <div class="font-semibold mt-2 truncate">${h(s.course_title || '')}</div>
        <div class="text-sm text-muted mt-0.5 flex items-center gap-1.5 flex-wrap">
          <a href="/user.html?id=${s.tutor_id}" class="font-semibold text-gray-900 hover:underline">${h(s.tutor_name || '')}</a>
          ${s.tutor_id_status === 'verified' ? '<span class="verified-stamp">✓ ID</span>' : ''}
          ${s.tutor_rating ? `<span class="text-xs">★ ${s.tutor_rating} (${s.tutor_reviews})</span>` : '<span class="text-xs">New tutor</span>'}
        </div>
        <div class="mt-3 flex items-end justify-between gap-3">
          <div class="text-xs leading-relaxed">${fmtTime(s.start_time)} to ${fmtTime(s.end_time)} · ${mins} min<br>${h(s.location || '')}</div>
          <div class="text-right shrink-0"><div class="font-semibold">${money(s.rate)}<span class="text-xs text-muted">/hr</span></div>${action}</div>
        </div>
      </div>
    </article>`;
}

export function stars(rating, cls = '') {
  const r = Math.round(Number(rating) || 0);
  return `<span class="stars ${cls}" aria-label="${r} out of 5">${'★'.repeat(r)}<span class="opacity-25">${'★'.repeat(5 - r)}</span></span>`;
}

export const statusChip = (status) => {
  const green = 'bg-green-50 text-green-700', amber = 'bg-amber-50 text-amber-700', red = 'bg-red-50 text-red-700',
    blue = 'bg-blue-50 text-blue-700', gray = 'bg-gray-100 text-gray-600';
  const colors = {
    approved: green, pending: amber, rejected: red, revoked: red, flagged: red, sold_out: gray,
    unlocked: green, awaiting_meetup: amber, meetup_confirmed: green, cancelled: gray,
    placed: amber, completed: green, disputed: red,
    requested: amber, confirmed: blue, declined: gray, open: amber, booked: blue,
    resolved: green, dismissed: gray, verified: green, unverified: gray, active: green, suspended: red,
  };
  return `<span class="status ${colors[status] || gray}">${h(String(status).replace(/_/g, ' '))}</span>`;
};

// ------------------------------------------------------------ listing UI
export function cover(l, size = 'md') {
  const cat = CATEGORY[l.category] || CATEGORY.notes;
  if (l.image_path) {
    return `<div class="cover"><img src="/media/${h(l.image_path)}" alt="" class="w-full h-full object-cover" loading="lazy"></div>`;
  }
  const big = size === 'lg';
  return `
    <div class="cover ${cat.bg} flex flex-col items-center justify-center gap-2">
      ${icon(cat.icon, big ? 'w-16 h-16' : 'w-10 h-10')}
      <div class="text-sm font-medium">${cat.label}</div>
    </div>`;
}

export function listingCard(l) {
  const user = getUser();
  const own = user && user.id === l.seller_id;
  return `
    <article class="index-card group" data-id="${l.id}">
      <a href="/listing.html?id=${l.id}" class="block">${cover(l)}</a>
      <div class="p-4 flex flex-col gap-3 flex-1">
        <div class="flex items-start justify-between gap-2">
          <span class="code-stamp">${h(l.course_code)}</span>
          ${own ? '<span class="chip">Yours</span>' : `
          <button class="wish-btn -mt-1 -mr-1 p-1.5 rounded-lg hover:bg-gray-100 ${l.wishlisted ? 'text-red-600' : ''}" data-wish="${l.id}" aria-label="Save to wishlist" title="Save to wishlist">
            ${icon(ICONS.heart, `w-5 h-5 ${l.wishlisted ? 'fill-current' : ''}`)}
          </button>`}
        </div>
        <a href="/listing.html?id=${l.id}" class="font-semibold leading-snug hover:text-brand line-clamp-2">${h(l.title)}</a>
        <div class="text-xs text-muted flex items-center gap-1.5 flex-wrap">
          <span>${h(l.seller_name)}</span>
          ${l.seller_id_status === 'verified' ? '<span class="verified-stamp">✓ ID</span>' : ''}
          ${l.rating ? `<span class="ml-auto">${stars(l.rating, 'text-[13px]')} <span class="">(${l.review_count})</span></span>` : ''}
        </div>
        <div class="mt-auto flex items-center justify-between pt-1">
          <span class="price-tag">${money(l.price)}</span>
          ${l.status === 'sold_out' || l.stock === 0 ? '<span class="status bg-gray-100 text-gray-600">Sold out</span>' : own ? '' : `
          <button class="btn btn-sm" data-add-cart="${l.id}">${icon(ICONS.plus, 'w-4 h-4')} Cart</button>`}
        </div>
      </div>
    </article>`;
}

// Page numbers: ‹ Prev 1 … 4 5 6 … 12 Next ›. Buttons carry data-page; the caller handles clicks.
export function pager({ page, pages }) {
  if (!pages || pages <= 1) return '';
  const nums = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((x, y) => x - y);
  const parts = [];
  nums.forEach((n, i) => {
    if (i && n - nums[i - 1] > 1) parts.push('<span class="px-2 text-muted">…</span>');
    parts.push(n === page
      ? `<span class="min-w-[36px] h-9 px-2 grid place-items-center rounded-md bg-brand text-white text-sm font-medium" aria-current="page">${n}</span>`
      : `<button class="min-w-[36px] h-9 px-2 rounded-md text-sm hover:bg-gray-100" data-page="${n}" aria-label="Page ${n}">${n}</button>`);
  });
  const step = (n, label, off) => off
    ? `<span class="btn btn-sm opacity-40 pointer-events-none">${label}</span>`
    : `<button class="btn btn-sm" data-page="${n}">${label}</button>`;
  return `<nav class="mt-8 flex flex-wrap items-center justify-center gap-1" aria-label="Pages">
    ${step(page - 1, '‹ Prev', page === 1)}<div class="flex items-center gap-1 mx-1">${parts.join('')}</div>${step(page + 1, 'Next ›', page === pages)}
  </nav>`;
}

// Wire up the heart and cart buttons inside any container of listing cards.
export function bindCardActions(container, listings) {
  container.addEventListener('click', async (e) => {
    const wish = e.target.closest('[data-wish]');
    const add = e.target.closest('[data-add-cart]');
    if (wish) {
      e.preventDefault();
      if (!getUser()) return toast('Log in to save items to your wishlist.', 'info');
      if (needsVerification()) return toast(verifyMessage(), 'error');
      const id = Number(wish.dataset.wish);
      const on = wish.classList.contains('text-red-600');
      try {
        await api(`/wishlist/${id}`, { method: on ? 'DELETE' : 'POST' });
        wish.classList.toggle('text-red-600', !on);
        wish.querySelector('svg').classList.toggle('fill-current', !on);
        toast(on ? 'Removed from wishlist' : 'Saved. We will tell you if the price drops.');
      } catch (err) { toast(err.message, 'error'); }
    }
    if (add) {
      e.preventDefault();
      const l = listings.find((x) => x.id === Number(add.dataset.addCart));
      try { cart.add(l); toast(`Added "${l.title.slice(0, 40)}" to cart`); } catch (err) { toast(err.message, 'error'); }
    }
  });
}

// ------------------------------------------------------------- feedback
export function toast(message, type = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) {
    box = Object.assign(document.createElement('div'), { id: 'toasts', className: 'fixed bottom-5 right-5 z-[70] flex flex-col gap-2 max-w-sm' });
    document.body.appendChild(box);
  }
  const color = { ok: 'border-l-4 border-l-green-500', error: 'border-l-4 border-l-red-500', info: 'border-l-4 border-l-brand' }[type] || '';
  const el = document.createElement('div');
  el.className = `toast ${color}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `${icon(type === 'error' ? ICONS.x : ICONS.check, 'w-4 h-4 shrink-0')}<span>${h(message)}</span>`;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

export function modal(title, bodyHtml, { wide = false } = {}) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `
    <div class="modal ${wide ? 'max-w-3xl' : ''}" role="dialog" aria-modal="true" aria-label="${h(title)}">
      <div class="flex items-start justify-between gap-4 mb-4">
        <h2 class="text-lg font-semibold">${h(title)}</h2>
        <button class="icon-btn shrink-0" data-close aria-label="Close">${icon(ICONS.x, 'w-4 h-4')}</button>
      </div>
      <div data-body>${bodyHtml}</div>
    </div>`;
  const close = () => back.remove();
  back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });
  document.body.appendChild(back);
  back.querySelector('input, textarea, select, button:not([data-close])')?.focus();
  return { el: back, body: back.querySelector('[data-body]'), close };
}

// Star picker used for reviews and tutor ratings.
export function starPicker(name = 'rating') {
  return `<div class="flex gap-1 text-3xl" data-stars>
    ${[1, 2, 3, 4, 5].map((n) => `<label class="cursor-pointer"><input type="radio" name="${name}" value="${n}" class="sr-only" ${n === 5 ? 'checked' : ''}><span data-star="${n}">★</span></label>`).join('')}
  </div>`;
}
export function bindStarPicker(root) {
  const wrap = root.querySelector('[data-stars]');
  if (!wrap) return;
  const paint = () => {
    const v = Number(wrap.querySelector('input:checked')?.value || 0);
    wrap.querySelectorAll('[data-star]').forEach((s) => { s.style.opacity = Number(s.dataset.star) <= v ? 1 : 0.2; });
  };
  wrap.addEventListener('change', paint);
  paint();
}

export function reportModal(targetType, targetId, title = 'Report a problem') {
  const reasons = {
    listing: [['scam', 'Looks like a scam'], ['poor_quality', 'Poor quality or missing pages'], ['copyright', 'Copyright problem'], ['wrong_item', 'Misleading description'], ['other', 'Something else']],
    user: [['abusive', 'Abusive or rude'], ['scam', 'Scam attempt'], ['other', 'Something else']],
    order_item: [['not_delivered', 'Not delivered or no meetup'], ['wrong_item', 'Wrong or damaged item'], ['poor_quality', 'Not as described'], ['scam', 'Scam'], ['other', 'Something else']],
  }[targetType];
  const m = modal(title, `
    <form class="space-y-4">
      <div><label class="label" for="r-reason">Reason</label>
        <select id="r-reason" name="reason" class="input">${reasons.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>
      <div><label class="label" for="r-details">What happened?</label>
        <textarea id="r-details" name="details" rows="4" class="input" required minlength="10" placeholder="Give the admin enough detail to act on it."></textarea></div>
      <p class="help">An admin reviews every report. ${targetType === 'order_item' ? 'Opening a dispute pauses this order until it is resolved.' : ''}</p>
      <button class="btn btn-coral w-full">${icon(ICONS.flag, 'w-4 h-4')} Submit</button>
    </form>`);
  m.body.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api('/reports', { method: 'POST', body: { target_type: targetType, target_id: targetId, reason: f.get('reason'), details: f.get('details') } });
      m.close();
      toast('Report sent. The admin will review it.');
      document.dispatchEvent(new CustomEvent('em:reported'));
    } catch (err) { toast(err.message, 'error'); }
  });
}

// -------------------------------------------------------------- layout
const LOGO = `
  <a href="/" class="flex items-center gap-2 shrink-0" aria-label="EduMarket home">
    <span class="grid place-items-center w-8 h-8 rounded-md bg-brand text-white">${icon(ICONS.book, 'w-5 h-5')}</span>
    <span class="font-semibold text-lg">EduMarket</span>
  </a>`;

export function renderLayout(active = '') {
  const user = getUser();
  const links = [
    ['catalog', '/catalog.html', 'Browse'],
    ['tutors', '/tutors.html', 'Tutors'],
    ...(user?.role === 'student' && !needsVerification(user) ? [isSeller(user) ? ['sell', '/dashboard.html#listings', 'Sell'] : ['sell', '/dashboard.html#seller', 'Become a seller']] : []),
    ...(user?.role === 'admin' ? [['admin', '/admin.html', 'Admin']] : []),
  ];
  const header = document.getElementById('site-header');
  if (header) {
    header.innerHTML = `
      <div class="border-b border-gray-200 bg-white sticky top-0 z-40">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
          ${LOGO}
          <nav class="hidden md:flex items-center gap-1 ml-4">
            ${links.map(([k, href, t]) => `<a href="${href}" class="nav-link ${active === k ? 'active' : ''}">${t}</a>`).join('')}
          </nav>
          <form action="/catalog.html" class="hidden lg:flex flex-1 max-w-sm ml-auto relative">
            <input name="q" class="input pl-10 py-2" placeholder="Search a course code or title" aria-label="Search listings">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-muted">${icon(ICONS.search, 'w-4 h-4')}</span>
          </form>
          <div class="flex items-center gap-2 ml-auto lg:ml-3">
            <a href="/cart.html" class="icon-btn" aria-label="Cart">${icon(ICONS.cart)}
              <span data-cart-count class="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 grid place-items-center rounded-full bg-red-600 text-white text-[10px] font-bold hidden">0</span></a>
            ${user ? `
              <a href="/messages.html" class="icon-btn hidden sm:inline-flex" aria-label="Messages">${icon(ICONS.chat)}
                <span data-msg-count class="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 grid place-items-center rounded-full bg-brand text-white text-[10px] font-bold hidden">0</span></a>
              <div class="relative">
                <button class="icon-btn" id="bell-btn" aria-label="Notifications" aria-haspopup="true">${icon(ICONS.bell)}
                  <span data-notif-count class="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 grid place-items-center rounded-full bg-red-600 text-white text-[10px] font-bold hidden">0</span></button>
                <div id="bell-menu" class="dropdown w-[340px] hidden"></div>
              </div>
              <div class="relative">
                <button class="flex items-center gap-2 px-2 py-1 rounded-md hover:bg-gray-100 text-sm font-medium" id="user-btn" aria-haspopup="true">
                  <span class="w-7 h-7 rounded-full bg-brand text-white grid place-items-center font-semibold text-xs">${h(initials(user.name))}</span>
                  <span class="hidden sm:inline max-w-[110px] truncate">${h(user.name.split(' ')[0])}</span>
                </button>
                <div id="user-menu" class="dropdown w-56 p-2 hidden">
                  <div class="px-3 py-2 border-b border-gray-200 mb-1"><div class="font-semibold truncate">${h(user.name)}</div><div class="text-xs text-muted truncate">${h(user.email)}</div></div>
                  ${user.role === 'admin' ? '<a href="/admin.html" class="block px-3 py-2 rounded-md hover:bg-gray-100 text-sm">Admin console</a>' : `
                  <a href="/dashboard.html" class="block px-3 py-2 rounded-md hover:bg-gray-100 text-sm">Dashboard</a>
                  <a href="/dashboard.html#orders" class="block px-3 py-2 rounded-md hover:bg-gray-100 text-sm">My orders</a>
                  <a href="/dashboard.html#wishlist" class="block px-3 py-2 rounded-md hover:bg-gray-100 text-sm">Wishlist</a>
                  <a href="/messages.html" class="block px-3 py-2 rounded-md hover:bg-gray-100 text-sm">Messages</a>
                  <a href="/dashboard.html#profile" class="block px-3 py-2 rounded-md hover:bg-gray-100 text-sm">Profile</a>`}
                  <button id="logout-btn" class="w-full text-left px-3 py-2 rounded-md hover:bg-gray-100 text-sm text-red-600 flex items-center gap-2">${icon(ICONS.logout, 'w-4 h-4')} Log out</button>
                </div>
              </div>` : `
              <a href="/login.html" class="btn btn-ghost hidden sm:inline-flex">Log in</a>
              <a href="/register.html" class="btn btn-primary">Sign up</a>`}
            <button class="icon-btn md:hidden" id="menu-btn" aria-label="Menu">${icon(ICONS.menu)}</button>
          </div>
        </div>
        <nav id="mobile-nav" class="md:hidden hidden border-t border-gray-200 px-4 py-3 flex flex-col gap-1">
          ${links.map(([k, href, t]) => `<a href="${href}" class="nav-link ${active === k ? 'active' : ''}">${t}</a>`).join('')}
          ${user ? '<a href="/messages.html" class="nav-link">Messages</a>' : '<a href="/login.html" class="nav-link">Log in</a>'}
        </nav>
      </div>
      ${needsVerification(user) ? `
      <div class="bg-amber-50 border-b border-amber-200 text-amber-900 text-sm">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>${h(verifyMessage(user))} Until then you can only browse.</span>
          <a href="/dashboard.html#profile" class="font-medium underline">${user.id_status === 'pending' ? 'Check status' : 'Upload ID card'}</a>
        </div>
      </div>` : ''}`;
    bindHeader();
  }
  const footer = document.getElementById('site-footer');
  if (footer) {
    footer.innerHTML = `
      <div class="mt-16 border-t border-gray-200 bg-white">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row gap-6 justify-between text-sm text-muted">
          <div>
            <div class="font-semibold text-gray-900">EduMarket</div>
            <p class="mt-1 max-w-sm">Web &amp; Internet Programming Lab project, Southeast University. Payments are simulated.</p>
          </div>
          <div class="flex flex-wrap gap-x-6 gap-y-2">
            <a href="/catalog.html?category=notes" class="hover:text-gray-900">Notes</a>
            <a href="/catalog.html?category=textbook" class="hover:text-gray-900">Textbooks</a>
            <a href="/catalog.html?category=hardware" class="hover:text-gray-900">Lab hardware</a>
            <a href="/tutors.html" class="hover:text-gray-900">Tutors</a>
            <button type="button" data-install class="hidden font-medium text-brand hover:underline">Install the app</button>
          </div>
        </div>
        <div class="border-t border-gray-100 py-4 text-center text-xs text-muted">© ${new Date().getFullYear()} EduMarket</div>
      </div>`;
  }
  fillIcons();
  setupApp();
  cart.save(cart.items()); // refresh badge
  if (user && getToken()) {
    refreshNotifications();
    connectSocket();
    refreshUser(user);
  }
}

// Re-read the account so changes made by the admin (ID verified, rejected) show up without logging in again.
async function refreshUser(stored) {
  try {
    const me = await api('/auth/me');
    setSession(getToken(), { ...stored, ...me });
    if (me.id_status !== stored.id_status || me.seller_status !== stored.seller_status) location.reload();
  } catch { /* ignore */ }
}

const initials = (name) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

function bindHeader() {
  const toggle = (btnId, menuId) => {
    const btn = document.getElementById(btnId);
    const menu = document.getElementById(menuId);
    if (!btn || !menu) return;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('.dropdown').forEach((d) => d !== menu && d.classList.add('hidden'));
      menu.classList.toggle('hidden');
      if (menuId === 'bell-menu' && !menu.classList.contains('hidden')) renderBell();
    });
  };
  toggle('user-btn', 'user-menu');
  toggle('bell-btn', 'bell-menu');
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.dropdown')) document.querySelectorAll('.dropdown').forEach((d) => d.classList.add('hidden'));
  });
  document.getElementById('menu-btn')?.addEventListener('click', () => document.getElementById('mobile-nav').classList.toggle('hidden'));
  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    await disablePush().catch(() => {}); // a shared device must not keep getting this user's notifications
    clearSession();
    location.href = '/';
  });
}

// ------------------------------------------------------- notifications
let notifState = { items: [], unread: 0, unread_messages: 0 };

export async function refreshNotifications() {
  try {
    notifState = await api('/notifications');
    paintCounts();
  } catch { /* ignore */ }
}
function paintCounts() {
  const set = (sel, n) => document.querySelectorAll(sel).forEach((el) => { el.textContent = n > 9 ? '9+' : n; el.classList.toggle('hidden', !n); });
  set('[data-notif-count]', notifState.unread);
  set('[data-msg-count]', notifState.unread_messages);
}
function renderBell() {
  const menu = document.getElementById('bell-menu');
  menu.innerHTML = `
    <div class="flex items-center justify-between px-4 py-3 border-b border-gray-200">
      <span class="font-semibold">Notifications</span>
      <button class="text-xs text-brand hover:underline" id="read-all">Mark all read</button>
    </div>
    <div class="max-h-[380px] overflow-y-auto">
      ${notifState.items.length ? notifState.items.map((n) => `
        <a href="${h(n.link || '#')}" data-nid="${n.id}" class="flex gap-3 px-4 py-3 border-b border-gray-200 hover:bg-gray-50 ${n.is_read ? 'opacity-60' : ''}">
          <span class="shrink-0 mt-1.5 w-2 h-2 rounded-full ${n.is_read ? 'bg-gray-300' : 'bg-brand'}"></span>
          <span class="text-sm leading-snug">${h(n.message)}<span class="block text-[10px] text-muted mt-1">${timeAgo(n.created_at)}</span></span>
        </a>`).join('') : '<p class="p-6 text-sm text-muted text-center">Nothing new yet.</p>'}
    </div>`;
  menu.querySelector('#read-all').addEventListener('click', async (e) => {
    e.stopPropagation();
    await api('/notifications/read-all', { method: 'PUT' });
    notifState.items.forEach((n) => { n.is_read = 1; });
    notifState.unread = 0;
    paintCounts();
    renderBell();
  });
  menu.querySelectorAll('[data-nid]').forEach((a) => a.addEventListener('click', () => {
    api(`/notifications/${a.dataset.nid}/read`, { method: 'PUT' }).catch(() => {});
  }));
}

// ------------------------------------------------------------ socket.io
let socketPromise = null;
export function connectSocket() {
  if (socketPromise) return socketPromise;
  socketPromise = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = '/socket.io/socket.io.js';
    s.onload = () => {
      const socket = window.io({ auth: { token: getToken(), visible: !document.hidden } });
      // Pushes go only to people with no EduMarket tab on screen (server/utils/push.js).
      document.addEventListener('visibilitychange', () => socket.emit('presence', { visible: !document.hidden }));
      socket.on('connect', () => socket.emit('presence', { visible: !document.hidden }));
      socket.on('notification', (n) => {
        notifState.items.unshift(n);
        notifState.unread += 1;
        paintCounts();
        toast(n.message, 'info');
      });
      socket.on('chat:message', (m) => {
        const me = getUser();
        if (m.sender_id !== me?.id && !location.pathname.startsWith('/messages')) {
          notifState.unread_messages += 1;
          paintCounts();
          toast(`New message from ${m.sender_name}`, 'info');
        }
      });
      resolve(socket);
    };
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
  return socketPromise;
}

// Open a chat with a user (from a listing or order) and go to the inbox.
export async function startChat(userId, listingId) {
  if (!getUser()) {
    location.href = `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
    return;
  }
  if (needsVerification()) { toast(verifyMessage(), 'error'); return; }
  try {
    const { id } = await api('/chat/start', { method: 'POST', body: { user_id: userId, listing_id: listingId || null } });
    location.href = `/messages.html?c=${id}`;
  } catch (err) { toast(err.message, 'error'); }
}

export const qs = (name) => new URLSearchParams(location.search).get(name);
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ------------------------------------------------------------ installable app (PWA)
let installPrompt = null;
let appReady = false;

function setupApp() {
  if (appReady) return;
  appReady = true;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

  // Offline bar
  const bar = document.createElement('div');
  bar.className = 'hidden fixed bottom-0 inset-x-0 z-50 bg-gray-900 text-white text-sm text-center py-2 px-4';
  bar.setAttribute('role', 'status');
  bar.textContent = 'You are offline. Showing pages saved on this device.';
  document.body.appendChild(bar);
  const paint = () => bar.classList.toggle('hidden', navigator.onLine);
  window.addEventListener('online', paint);
  window.addEventListener('offline', paint);
  paint();

  // "Install the app" appears when the browser allows it (Chrome, Edge, Android).
  const showInstall = (on) => document.querySelectorAll('[data-install]').forEach((b) => b.classList.toggle('hidden', !on));
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; showInstall(true); });
  window.addEventListener('appinstalled', () => { installPrompt = null; showInstall(false); toast('EduMarket is installed.'); });
  document.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-install]') || !installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    showInstall(false);
  });
  if (installPrompt) showInstall(true);
}

function clearSavedUserData() {
  navigator.serviceWorker?.controller?.postMessage('clear-user-data');
}

// ------------------------------------------------------------ push notifications
const b64ToBytes = (b64) => {
  const raw = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// 'unsupported' | 'denied' | 'on' | 'off'
export async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

export async function enablePush() {
  if (!pushSupported()) throw new Error('This browser does not support notifications. On iPhone, add EduMarket to the Home Screen first.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked. Allow them in the browser settings for this site.');
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const { key } = await api('/push/key');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
  await api('/push/subscribe', { method: 'POST', body: sub.toJSON() });
}

export async function disablePush() {
  const reg = await navigator.serviceWorker?.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  if (getToken()) await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
}
