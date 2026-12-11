import {
  api, renderLayout, requireLogin, getUser, setSession, getToken, toast, modal, h, money, fmtDate, fmtDateTime, timeAgo, toDate,
  toInputDateTime, CATEGORY, CONDITION, icon, ICONS, statusChip, stars, starPicker, bindStarPicker, downloadFile,
  startChat, reportModal, fillIcons,
} from '../core.js';
import { createCalendar } from '../calendar.js';

const user = requireLogin('student');
renderLayout('dashboard');
document.getElementById('dash-title').textContent = `Hi, ${user.name.split(' ')[0]}`;

const panel = document.getElementById('panel');
let courses = [];
let charts = [];

const TABS = {
  overview: renderOverview, orders: renderOrders, sales: renderSales, listings: renderListings,
  tutoring: renderTutoring, bookings: renderBookings, wishlist: renderWishlist, reports: renderReports, profile: renderProfile,
};

async function route() {
  const tab = TABS[location.hash.slice(1)] ? location.hash.slice(1) : 'overview';
  document.querySelectorAll('[data-tab]').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
  charts.forEach((c) => c.destroy());
  charts = [];
  panel.innerHTML = '<div class="skeleton h-64"></div>';
  try {
    await TABS[tab]();
    fillIcons(panel);
  } catch (err) {
    panel.innerHTML = `<div class="empty">${h(err.message)}</div>`;
  }
}
window.addEventListener('hashchange', route);
document.addEventListener('em:reported', route);

document.querySelector('[data-quick="new-listing"]').addEventListener('click', () => listingForm());
document.querySelector('[data-quick="new-slot"]').addEventListener('click', () => slotForm());

const courseOptions = (selected) => courses.map((c) => `<option value="${h(c.code)}" ${c.code === selected ? 'selected' : ''}>${h(c.code)} · ${h(c.title)}</option>`).join('');
const PICK_BG = { notes: 'has-[:checked]:bg-highlight', textbook: 'has-[:checked]:bg-sky', hardware: 'has-[:checked]:bg-peach' };
const card = (inner, cls = '') => `<div class="panel p-6 ${cls}">${inner}</div>`;
const emptyBox = (title, text, btn = '') => `<div class="empty"><div class="font-display text-2xl font-bold text-ink">${title}</div><p class="mt-2">${text}</p>${btn}</div>`;

// ================================================================ overview
async function renderOverview() {
  const s = await api('/orders/seller-stats');
  const t = s.totals;
  const tiles = [
    ['Revenue', money(t.revenue), 'bg-highlight', 'From items you sold'],
    ['Items sold', t.items_sold, 'bg-sky', `${t.buyers} different buyers`],
    ['Seller rating', t.avg_rating ? `★ ${t.avg_rating}` : '–', 'bg-mint', `${t.reviews} reviews`],
    ['Tutoring', money(s.tutoring.earned), 'bg-peach', `${s.tutoring.sessions} sessions${s.tutoring.avg_rating ? ` · ★ ${s.tutoring.avg_rating}` : ''}`],
  ];
  panel.innerHTML = `
    ${t.pending_meetups ? `<a href="#sales" class="panel-flat bg-highlight p-4 mb-6 flex items-center justify-between font-semibold">You have ${t.pending_meetups} sale${t.pending_meetups > 1 ? 's' : ''} waiting for a meetup. <span class="btn btn-sm">Open sales</span></a>` : ''}
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-5">
      ${tiles.map(([k, v, bg, sub], i) => `
        <div class="panel ${bg} p-5 ${i % 2 ? 'rotate-[0.5deg]' : 'rotate-[-0.5deg]'}">
          <div class="section-label text-ink/70">${k}</div>
          <div class="font-display font-black text-4xl mt-2">${v}</div>
          <div class="text-xs mt-1">${sub}</div>
        </div>`).join('')}
    </div>
    <div class="mt-6 grid lg:grid-cols-[1.6fr_1fr] gap-6">
      ${card(`<div class="flex items-center justify-between"><h2 class="text-2xl font-bold">Sales, last 6 months</h2><span class="chip">BDT</span></div><div class="mt-4 h-72"><canvas id="chart-monthly" aria-label="Monthly revenue chart"></canvas></div>`)}
      ${card(`<h2 class="text-2xl font-bold">Revenue by type</h2><div class="mt-4 h-72 grid place-items-center">${s.by_category.length ? '<canvas id="chart-cat" aria-label="Revenue by category chart"></canvas>' : '<p class="text-muted text-sm">No sales yet.</p>'}</div>`)}
    </div>
    ${card(`
      <h2 class="text-2xl font-bold">Your top listings</h2>
      <div class="overflow-x-auto mt-3">
        <table class="table"><thead><tr><th>Listing</th><th>Views</th><th>Sold</th><th class="text-right">Revenue</th></tr></thead>
        <tbody>${s.top.map((l) => `<tr><td><a href="/listing.html?id=${l.id}" class="font-semibold hover:underline">${h(l.title)}</a></td><td class="font-mono">${l.views}</td><td class="font-mono">${l.sold}</td><td class="font-mono text-right">${money(l.revenue)}</td></tr>`).join('') || '<tr><td colspan="4" class="text-muted">No listings yet. <a href="#listings" class="underline">Create one.</a></td></tr>'}</tbody></table>
      </div>`, 'mt-6')}`;

  if (!window.Chart) return;
  Chart.defaults.font.family = '"IBM Plex Mono", monospace';
  Chart.defaults.color = '#161616';
  const labels = s.monthly.map((m) => new Date(`${m.month}-01T00:00`).toLocaleDateString('en-US', { month: 'short' }));
  charts.push(new Chart(document.getElementById('chart-monthly'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Revenue (৳)', data: s.monthly.map((m) => m.revenue), backgroundColor: '#FFD449',
        borderColor: '#161616', borderWidth: 2, borderRadius: 6, borderSkipped: false,
      }, {
        type: 'line', label: 'Items sold', data: s.monthly.map((m) => m.items), yAxisID: 'y2',
        borderColor: '#1F5F4A', backgroundColor: '#1F5F4A', borderWidth: 3, pointRadius: 5, pointBorderColor: '#161616', pointBorderWidth: 2, tension: 0.3,
      }],
    },
    options: {
      maintainAspectRatio: false,
      plugins: { legend: { labels: { boxWidth: 14 } } },
      scales: {
        y: { beginAtZero: true, grid: { color: 'rgba(22,22,22,.1)' }, border: { color: '#161616', width: 2 } },
        y2: { beginAtZero: true, position: 'right', grid: { display: false }, ticks: { precision: 0 } },
        x: { grid: { display: false }, border: { color: '#161616', width: 2 } },
      },
    },
  }));
  if (s.by_category.length) {
    charts.push(new Chart(document.getElementById('chart-cat'), {
      type: 'doughnut',
      data: {
        labels: s.by_category.map((c) => CATEGORY[c.category].label),
        datasets: [{ data: s.by_category.map((c) => c.revenue), backgroundColor: s.by_category.map((c) => CATEGORY[c.category].hex), borderColor: '#161616', borderWidth: 2 }],
      },
      options: { maintainAspectRatio: false, cutout: '58%', plugins: { legend: { position: 'bottom' } } },
    }));
  }
}

// ================================================================== orders
async function renderOrders() {
  const orders = await api('/orders/mine');
  if (!orders.length) {
    panel.innerHTML = emptyBox('No orders yet', 'Notes you buy unlock here instantly.', '<a href="/catalog.html" class="btn btn-primary mt-5">Browse the board</a>');
    return;
  }
  panel.innerHTML = `<div class="space-y-6">${orders.map((o) => `
    <article class="panel overflow-hidden">
      <header class="flex flex-wrap items-center gap-3 justify-between px-5 py-3 border-b-2 border-ink bg-card">
        <div class="flex items-center gap-3 flex-wrap">
          <span class="font-display font-black text-xl">Order #${o.id}</span>
          ${statusChip(o.status)}
          <span class="font-mono text-xs text-muted">${fmtDate(o.created_at)} · ${h(o.payment_ref)}</span>
        </div>
        <div class="flex items-center gap-3">
          <span class="font-mono font-semibold">${money(o.total)}</span>
          <button class="btn btn-sm" data-invoice="${o.id}">${icon(ICONS.invoice, 'w-4 h-4')} Invoice</button>
        </div>
      </header>
      <div class="divide-y-2 divide-ink/10">
        ${o.items.map((it) => orderItemRow(it)).join('')}
      </div>
    </article>`).join('')}</div>`;

  const find = (itemId) => orders.flatMap((o) => o.items).find((i) => i.id === itemId);
  panel.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    try {
      if (d.invoice) await downloadFile(`/orders/${d.invoice}/invoice`, `EduMarket-Invoice-${d.invoice}.pdf`);
      if (d.download) await downloadFile(`/listings/${d.download}/download`, `${find(Number(d.item)).title_snapshot}.pdf`);
      if (d.confirm) {
        if (!confirm('Confirm that you received this item? This completes the sale.')) return;
        await api(`/orders/items/${d.confirm}/confirm`, { method: 'PUT' });
        toast('Meetup confirmed. You can review the item now.');
        route();
      }
      if (d.cancelItem) {
        if (!confirm('Cancel this item? The mock payment is refunded.')) return;
        await api(`/orders/items/${d.cancelItem}/cancel`, { method: 'PUT' });
        toast('Item cancelled');
        route();
      }
      if (d.review) reviewForm(find(Number(d.review)));
      if (d.dispute) reportModal('order_item', Number(d.dispute), 'Open a dispute');
      if (d.chat) startChat(Number(d.chat), Number(d.listing));
    } catch (err) { toast(err.message, 'error'); }
  };
}

function orderItemRow(it) {
  const cat = CATEGORY[it.category];
  let action = '';
  if (it.status === 'unlocked') {
    action = `<button class="btn btn-sm btn-primary" data-download="${it.listing_id}" data-item="${it.id}">${icon(ICONS.download, 'w-4 h-4')} Download</button>`;
  } else if (it.status === 'awaiting_meetup') {
    action = it.meetup_location
      ? `<button class="btn btn-sm btn-primary" data-confirm="${it.id}">${icon(ICONS.check, 'w-4 h-4')} I got it</button>`
      : '<span class="text-xs text-muted">Waiting for the seller to set a meetup</span>';
    action += ` <button class="btn btn-sm btn-ghost" data-cancel-item="${it.id}">Cancel</button>`;
  }
  const canReview = ['unlocked', 'meetup_confirmed'].includes(it.status) && !it.my_rating;
  return `
    <div class="p-5 flex flex-col md:flex-row md:items-center gap-4">
      <span class="w-12 h-12 shrink-0 rounded-lg border-2 border-ink grid place-items-center ${cat.bg}">${icon(cat.icon, 'w-6 h-6')}</span>
      <div class="flex-1 min-w-0">
        <a href="/listing.html?id=${it.listing_id}" class="font-semibold hover:underline">${h(it.title_snapshot)}</a>
        <div class="flex flex-wrap items-center gap-2 mt-1 text-xs">
          ${statusChip(it.status)}
          <span class="font-mono text-muted">${h(it.course_code)} · ${h(it.seller_name)} · ${money(it.price * it.qty)}${it.qty > 1 ? ` (×${it.qty})` : ''}</span>
          ${it.dispute_status ? `<span class="chip bg-coral text-white">Dispute ${h(it.dispute_status)}</span>` : ''}
        </div>
        ${it.meetup_location && it.status === 'awaiting_meetup' ? `<div class="mt-2 inline-flex items-center gap-2 text-sm bg-highlight/50 border-2 border-ink rounded-lg px-2.5 py-1">${icon(ICONS.pin, 'w-4 h-4')} ${h(it.meetup_location)} · ${fmtDateTime(it.meetup_time)}</div>` : ''}
        ${it.my_rating ? `<div class="mt-1 text-xs">Your review: ${stars(it.my_rating, 'text-[13px]')}</div>` : ''}
      </div>
      <div class="flex flex-wrap items-center gap-2 md:justify-end">
        ${action}
        ${canReview ? `<button class="btn btn-sm btn-yellow" data-review="${it.id}">${icon(ICONS.star, 'w-4 h-4')} Review</button>` : ''}
        <button class="btn btn-sm btn-ghost" data-chat="${it.seller_id}" data-listing="${it.listing_id}" title="Message seller">${icon(ICONS.chat, 'w-4 h-4')}</button>
        ${it.status !== 'cancelled' && !it.dispute_status ? `<button class="btn btn-sm btn-ghost text-muted" data-dispute="${it.id}" title="Open a dispute">${icon(ICONS.flag, 'w-4 h-4')}</button>` : ''}
      </div>
    </div>`;
}

function reviewForm(it) {
  const m = modal('Review your purchase', `
    <form class="space-y-4">
      <p class="font-semibold">${h(it.title_snapshot)}</p>
      <div><span class="label">Rating</span>${starPicker()}</div>
      <div><label class="label" for="rv-comment">Comment (optional)</label><textarea id="rv-comment" name="comment" rows="3" class="input" maxlength="600" placeholder="What should other students know?"></textarea></div>
      <button class="btn btn-primary w-full">Post review</button>
    </form>`);
  bindStarPicker(m.body);
  m.body.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api(`/orders/items/${it.id}/review`, { method: 'POST', body: { rating: Number(f.get('rating')), comment: f.get('comment') } });
      m.close();
      toast('Thanks for the review!');
      route();
    } catch (err) { toast(err.message, 'error'); }
  });
}

// =================================================================== sales
async function renderSales() {
  const sales = await api('/orders/sales');
  if (!sales.length) {
    panel.innerHTML = emptyBox('No sales yet', 'When someone buys your listing it shows up here.', '<a href="#listings" class="btn btn-primary mt-5">Manage listings</a>');
    return;
  }
  panel.innerHTML = card(`
    <div class="flex items-center justify-between flex-wrap gap-3">
      <h2 class="text-2xl font-bold">Items you sold</h2>
      <span class="font-mono text-sm">${sales.filter((s) => s.status === 'awaiting_meetup').length} waiting for a meetup</span>
    </div>
    <div class="overflow-x-auto mt-4">
      <table class="table">
        <thead><tr><th>Item</th><th>Buyer</th><th>Status</th><th>Meetup</th><th class="text-right">Actions</th></tr></thead>
        <tbody>
          ${sales.map((s) => `
            <tr>
              <td><a href="/listing.html?id=${s.listing_id}" class="font-semibold hover:underline">${h(s.title_snapshot)}</a>
                <div class="font-mono text-xs text-muted">#${s.order_id} · ${fmtDate(s.created_at)} · ${money(s.price * s.qty)}${s.qty > 1 ? ` ×${s.qty}` : ''}</div></td>
              <td>${h(s.buyer_name)}</td>
              <td>${statusChip(s.status)}${s.dispute_status ? `<div class="mt-1"><span class="chip bg-coral text-white">Dispute ${h(s.dispute_status)}</span></div>` : ''}</td>
              <td class="text-xs">${s.fulfillment === 'digital' ? '<span class="text-muted">Instant PDF</span>' : s.meetup_location ? `${h(s.meetup_location)}<br><span class="font-mono">${fmtDateTime(s.meetup_time)}</span>` : '<span class="text-coral font-semibold">Not set yet</span>'}</td>
              <td class="text-right whitespace-nowrap">
                ${s.status === 'awaiting_meetup' ? `<button class="btn btn-sm btn-yellow" data-meetup="${s.id}">${icon(ICONS.pin, 'w-4 h-4')} ${s.meetup_location ? 'Change' : 'Set'} meetup</button>
                  <button class="btn btn-sm btn-ghost" data-cancel-item="${s.id}">Cancel</button>` : ''}
                <button class="btn btn-sm btn-ghost" data-chat="${s.buyer_id}" data-listing="${s.listing_id}" title="Message buyer">${icon(ICONS.chat, 'w-4 h-4')}</button>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`);

  panel.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.chat) return startChat(Number(d.chat), Number(d.listing));
    if (d.cancelItem) {
      if (!confirm('Cancel this sale? The buyer gets a mock refund and the stock goes back.')) return;
      try { await api(`/orders/items/${d.cancelItem}/cancel`, { method: 'PUT' }); toast('Sale cancelled'); route(); } catch (err) { toast(err.message, 'error'); }
    }
    if (d.meetup) {
      const s = sales.find((x) => x.id === Number(d.meetup));
      const tomorrow = new Date(Date.now() + 86400000);
      tomorrow.setHours(14, 0, 0, 0);
      const m = modal('Set a campus meetup', `
        <form class="space-y-4">
          <p class="text-sm">For <b>${h(s.title_snapshot)}</b> with ${h(s.buyer_name)}. Pick a busy, public spot on campus.</p>
          <div><label class="label" for="mt-loc">Where</label><input id="mt-loc" name="location" class="input" required list="spots" value="${h(s.meetup_location || '')}" placeholder="Library gate, permanent campus">
            <datalist id="spots"><option>Library gate, permanent campus</option><option>Main building lobby</option><option>Cafeteria, 2nd floor</option><option>Lab 501, 5th floor</option></datalist></div>
          <div><label class="label" for="mt-time">When</label><input id="mt-time" name="time" type="datetime-local" class="input" required value="${s.meetup_time ? s.meetup_time.slice(0, 16).replace(' ', 'T') : toInputDateTime(tomorrow)}"></div>
          <button class="btn btn-primary w-full">Send to buyer</button>
        </form>`);
      m.body.querySelector('form').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
          await api(`/orders/items/${s.id}/meetup`, { method: 'PUT', body: { location: ev.target.location.value, time: ev.target.time.value } });
          m.close();
          toast('Meetup sent. The buyer was notified.');
          route();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  };
}

// ================================================================ listings
async function renderListings() {
  const mine = await api('/listings/mine');
  panel.innerHTML = `
    <div class="flex items-center justify-between mb-5">
      <p class="text-muted text-sm">New listings and edits wait for admin approval before going live.</p>
      <button class="btn btn-yellow" id="new-listing">${icon(ICONS.plus, 'w-4 h-4')} New listing</button>
    </div>
    ${mine.length ? `<div class="grid md:grid-cols-2 gap-5">${mine.map((l) => `
      <article class="panel p-4 flex gap-4">
        <a href="/listing.html?id=${l.id}" class="w-24 h-24 shrink-0 rounded-lg border-2 border-ink overflow-hidden grid place-items-center ${CATEGORY[l.category].bg} ${CATEGORY[l.category].pattern}">
          ${l.image_path ? `<img src="/media/${h(l.image_path)}" alt="" class="w-full h-full object-cover">` : `<span class="font-display font-black text-lg text-center px-1 leading-tight">${h(l.course_code)}</span>`}
        </a>
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-2 flex-wrap">${statusChip(l.status)}<span class="code-stamp">${h(l.course_code)}</span></div>
          <a href="/listing.html?id=${l.id}" class="block font-semibold mt-1.5 hover:underline line-clamp-2">${h(l.title)}</a>
          <div class="font-mono text-xs text-muted mt-1">${money(l.price)} · ${l.category === 'notes' ? `${l.page_count || '?'} pages` : `stock ${l.stock}`} · ${l.sold} sold · ${l.views} views</div>
          ${l.admin_note && ['rejected', 'flagged'].includes(l.status) ? `<div class="mt-2 text-xs bg-coral/15 border-2 border-coral rounded-lg px-2 py-1"><b>Admin:</b> ${h(l.admin_note)}</div>` : ''}
          <div class="mt-3 flex gap-2">
            <button class="btn btn-sm" data-edit="${l.id}">Edit</button>
            <button class="btn btn-sm btn-ghost text-coral" data-delete="${l.id}">Remove</button>
          </div>
        </div>
      </article>`).join('')}</div>` : emptyBox('Nothing listed yet', 'Upload notes once and sell them all semester, or clear out last term’s books.')}`;

  document.getElementById('new-listing').addEventListener('click', () => listingForm());
  panel.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.edit) listingForm(mine.find((l) => l.id === Number(b.dataset.edit)));
    if (b.dataset.delete) {
      if (!confirm('Remove this listing?')) return;
      try { await api(`/listings/${b.dataset.delete}`, { method: 'DELETE' }); toast('Listing removed'); route(); } catch (err) { toast(err.message, 'error'); }
    }
  };
}

function listingForm(l = null) {
  const editing = !!l;
  const m = modal(editing ? 'Edit listing' : 'New listing', `
    <form class="space-y-4" enctype="multipart/form-data">
      ${editing ? `<input type="hidden" name="category" value="${l.category}"><p class="chip ${CATEGORY[l.category].bg}">${CATEGORY[l.category].label}</p>` : `
      <fieldset><legend class="label">What are you selling?</legend>
        <div class="grid grid-cols-3 gap-2">
          ${Object.entries(CATEGORY).map(([k, c], i) => `
            <label class="border-2 border-ink rounded-lg p-3 text-center cursor-pointer text-sm font-semibold ${PICK_BG[k]} has-[:checked]:shadow-hard-sm">
              <input type="radio" name="category" value="${k}" class="sr-only" ${i === 0 ? 'checked' : ''}>
              <span class="flex justify-center mb-1">${icon(c.icon, 'w-6 h-6')}</span>${c.short}</label>`).join('')}
        </div></fieldset>`}
      <div><label class="label" for="lf-title">Title</label><input id="lf-title" name="title" class="input" required minlength="4" maxlength="150" value="${h(l?.title || '')}" placeholder="e.g. DBMS complete notes (mid + final)"></div>
      <div><label class="label" for="lf-course">Course</label><select id="lf-course" name="course_code" class="input" required>${courseOptions(l?.course_code)}</select></div>
      <div><label class="label" for="lf-desc">Description</label><textarea id="lf-desc" name="description" rows="4" class="input" required minlength="15">${h(l?.description || '')}</textarea></div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="label" for="lf-price">Price (৳)</label><input id="lf-price" name="price" type="number" min="10" step="1" class="input" required value="${l ? l.price : ''}"></div>
        <div data-physical><label class="label" for="lf-stock">Quantity</label><input id="lf-stock" name="stock" type="number" min="1" max="50" class="input" value="${l?.stock || 1}"></div>
      </div>
      <div data-physical><label class="label" for="lf-cond">Condition</label>
        <select id="lf-cond" name="item_condition" class="input">${Object.entries(CONDITION).map(([k, v]) => `<option value="${k}" ${l?.item_condition === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div data-notes><label class="label" for="lf-file">Notes PDF ${editing ? '(leave empty to keep the current file)' : ''}</label>
        <input id="lf-file" name="file" type="file" accept="application/pdf" class="input py-2" ${editing ? '' : 'required'}>
        <p class="help">Buyers see the first 2 pages, watermarked, as a free preview.</p></div>
      <div><label class="label" for="lf-img">Cover photo (optional)</label><input id="lf-img" name="image" type="file" accept="image/jpeg,image/png,image/webp" class="input py-2">
        <p class="help">No photo? We draw a cover from the course code.</p></div>
      <button class="btn btn-primary w-full">${editing ? 'Save changes' : 'Submit for approval'}</button>
    </form>`);
  const form = m.body.querySelector('form');
  const sync = () => {
    const cat = form.category.value;
    m.body.querySelectorAll('[data-physical]').forEach((el) => el.classList.toggle('hidden', cat === 'notes'));
    m.body.querySelectorAll('[data-notes]').forEach((el) => el.classList.toggle('hidden', cat !== 'notes'));
    const file = form.querySelector('#lf-file');
    file.required = cat === 'notes' && !editing;
  };
  form.addEventListener('change', sync);
  sync();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    if (!fd.get('file')?.size) fd.delete('file');
    if (!fd.get('image')?.size) fd.delete('image');
    const btn = form.querySelector('button[class*="btn-primary"]');
    btn.disabled = true;
    try {
      const r = await api(editing ? `/listings/${l.id}` : '/listings', { method: editing ? 'PUT' : 'POST', form: fd });
      m.close();
      toast(r.status === 'pending' ? 'Submitted. An admin will review it soon.' : 'Saved');
      if (location.hash !== '#listings') location.hash = '#listings'; else route();
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

// ================================================================ tutoring
async function renderTutoring() {
  const slots = await api('/tutoring/mine');
  const requests = slots.flatMap((s) => (s.bookings || []).filter((b) => b.status === 'requested').map((b) => ({ ...b, slot: s })));
  const confirmed = slots.flatMap((s) => (s.bookings || []).filter((b) => b.status === 'confirmed').map((b) => ({ ...b, slot: s })));
  const reviews = await api(`/tutoring/tutors/${user.id}/reviews`);
  const tone = (s) => {
    const b = (s.bookings || []).find((x) => ['requested', 'confirmed', 'completed'].includes(x.status));
    if (!b) return toDate(s.start_time) < new Date() ? 'ink' : 'mint';
    return { requested: 'highlight', confirmed: 'sky', completed: 'ink' }[b.status];
  };

  panel.innerHTML = `
    <div class="grid lg:grid-cols-[1.4fr_1fr] gap-6 items-start">
      <div>
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-2xl font-bold">Your tutoring calendar</h2>
          <button class="btn btn-yellow btn-sm" id="add-slot">${icon(ICONS.plus, 'w-4 h-4')} Add slot</button>
        </div>
        <div id="tutor-cal"></div>
        <div class="flex flex-wrap gap-3 mt-3 text-xs font-mono">
          <span class="flex items-center gap-1"><span class="w-3 h-3 bg-mint border border-ink rounded-sm"></span>Open</span>
          <span class="flex items-center gap-1"><span class="w-3 h-3 bg-highlight border border-ink rounded-sm"></span>Requested</span>
          <span class="flex items-center gap-1"><span class="w-3 h-3 bg-sky border border-ink rounded-sm"></span>Confirmed</span>
          <span class="flex items-center gap-1"><span class="w-3 h-3 bg-ink border border-ink rounded-sm"></span>Past / done</span>
        </div>
        <div id="day-detail" class="mt-5"></div>
      </div>
      <div class="space-y-6">
        ${card(`<h2 class="text-xl font-bold">Requests <span class="font-mono text-sm">(${requests.length})</span></h2>
          <div class="mt-3 space-y-3">${requests.map((b) => `
            <div class="border-2 border-ink rounded-xl p-3 bg-highlight/30">
              <div class="font-semibold">${h(b.student_name)} · <span class="code-stamp">${h(b.slot.course_code)}</span></div>
              <div class="font-mono text-xs mt-1">${fmtDateTime(b.slot.start_time)}</div>
              ${b.note ? `<p class="text-sm mt-1 italic">“${h(b.note)}”</p>` : ''}
              <div class="mt-2 flex gap-2"><button class="btn btn-sm btn-primary" data-act="confirm" data-b="${b.id}">Confirm</button><button class="btn btn-sm" data-act="decline" data-b="${b.id}">Decline</button></div>
            </div>`).join('') || '<p class="text-sm text-muted">No pending requests.</p>'}</div>`)}
        ${card(`<h2 class="text-xl font-bold">Confirmed sessions</h2>
          <div class="mt-3 space-y-3">${confirmed.map((b) => `
            <div class="border-2 border-ink rounded-xl p-3">
              <div class="font-semibold">${h(b.student_name)} · <span class="code-stamp">${h(b.slot.course_code)}</span></div>
              <div class="font-mono text-xs mt-1">${fmtDateTime(b.slot.start_time)} · ${h(b.slot.location)}</div>
              <div class="mt-2 flex gap-2">
                ${toDate(b.slot.start_time) <= new Date() ? `<button class="btn btn-sm btn-primary" data-act="complete" data-b="${b.id}">Mark complete</button>` : '<span class="text-xs text-muted">Mark complete after it starts</span>'}
                <button class="btn btn-sm btn-ghost" data-chat="${b.student_id}">${icon(ICONS.chat, 'w-4 h-4')}</button>
              </div>
            </div>`).join('') || '<p class="text-sm text-muted">None right now.</p>'}</div>`)}
        ${card(`<h2 class="text-xl font-bold">What students said</h2>
          <div class="mt-3 space-y-3">${reviews.map((r) => `<div class="border-b border-ink/15 pb-3 last:border-0">${stars(r.rating, 'text-[13px]')} <span class="code-stamp ml-1">${h(r.course_code)}</span>${r.comment ? `<p class="text-sm mt-1">${h(r.comment)}</p>` : ''}<div class="font-mono text-[11px] text-muted mt-1">${h(r.student)} · ${timeAgo(r.rated_at)}</div></div>`).join('') || '<p class="text-sm text-muted">Ratings appear after completed sessions.</p>'}</div>`)}
      </div>
    </div>`;

  const showDay = (key) => {
    const list = slots.filter((s) => key && s.start_time.startsWith(key));
    document.getElementById('day-detail').innerHTML = key ? `
      <h3 class="font-sans font-bold mb-2">${fmtDate(`${key} 00:00:00`)}</h3>
      ${list.map((s) => `
        <div class="panel-flat p-3 mb-2 flex items-center justify-between gap-3">
          <div><span class="code-stamp">${h(s.course_code)}</span> <span class="font-mono text-sm ml-1">${fmtDateTime(s.start_time)}</span> ${statusChip(s.status)}
            <div class="text-xs text-muted mt-1">${h(s.location)} · ${money(s.rate)}/hr${(s.bookings || []).length ? ` · ${s.bookings.map((b) => `${h(b.student_name)} (${b.status})`).join(', ')}` : ''}</div></div>
          ${toDate(s.start_time) > new Date() ? `<button class="btn btn-sm btn-ghost text-coral" data-cancel-slot="${s.id}">Cancel</button>` : ''}
        </div>`).join('') || `<p class="text-sm text-muted">No slots this day. <button class="underline font-semibold" data-add-on="${key}">Add one</button></p>`}` : '';
  };
  createCalendar(document.getElementById('tutor-cal'), {
    events: slots.map((s) => ({ id: s.id, start: s.start_time, label: s.course_code, tone: tone(s) })),
    onDay: showDay,
    onEvent: (sid) => showDay(slots.find((s) => s.id === Number(sid)).start_time.slice(0, 10)),
  });
  document.getElementById('add-slot').addEventListener('click', () => slotForm());

  panel.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    try {
      if (d.act) {
        await api(`/tutoring/bookings/${d.b}`, { method: 'PUT', body: { action: d.act } });
        toast({ confirm: 'Session confirmed', decline: 'Request declined, slot reopened', complete: 'Marked complete. The student can rate you now.' }[d.act]);
        route();
      }
      if (d.cancelSlot) {
        if (!confirm('Cancel this slot? Any student who booked it is notified.')) return;
        await api(`/tutoring/slots/${d.cancelSlot}`, { method: 'DELETE' });
        toast('Slot cancelled');
        route();
      }
      if (d.addOn) slotForm(d.addOn);
      if (d.chat) startChat(Number(d.chat));
    } catch (err) { toast(err.message, 'error'); }
  };
}

function slotForm(dayKey) {
  const start = dayKey ? new Date(`${dayKey}T15:00`) : new Date(Date.now() + 86400000);
  if (!dayKey) start.setHours(15, 0, 0, 0);
  if (start < new Date()) start.setTime(Date.now() + 3600000);
  const m = modal('Add a tutoring slot', `
    <form class="space-y-4">
      <div><label class="label" for="sf-course">Course</label><select id="sf-course" name="course_code" class="input" required>${courseOptions()}</select></div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="label" for="sf-start">Starts</label><input id="sf-start" name="start_time" type="datetime-local" class="input" required value="${toInputDateTime(start)}"></div>
        <div><label class="label" for="sf-len">Length</label><select id="sf-len" name="duration" class="input"><option value="60">1 hour</option><option value="90">1.5 hours</option><option value="120">2 hours</option><option value="45">45 min</option></select></div>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="label" for="sf-rate">Rate per hour (৳)</label><input id="sf-rate" name="rate" type="number" min="50" class="input" required value="300"></div>
        <div><label class="label" for="sf-mode">Mode</label><select id="sf-mode" name="mode" class="input"><option value="in_person">In person</option><option value="online">Online</option></select></div>
      </div>
      <div><label class="label" for="sf-loc">Where</label><input id="sf-loc" name="location" class="input" required placeholder="Library discussion room 2, or Google Meet"></div>
      <button class="btn btn-primary w-full">Publish slot</button>
    </form>`);
  m.body.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const s = new Date(f.start_time.value);
    const end = new Date(s.getTime() + Number(f.elements.namedItem('duration').value) * 60000);
    try {
      await api('/tutoring/slots', {
        method: 'POST',
        body: { course_code: f.course_code.value, start_time: f.start_time.value, end_time: toInputDateTime(end), rate: f.rate.value, mode: f.mode.value, location: f.location.value },
      });
      m.close();
      toast('Slot published. Students can book it now.');
      if (location.hash !== '#tutoring') location.hash = '#tutoring'; else route();
    } catch (err) { toast(err.message, 'error'); }
  });
}

// ================================================================ bookings
async function renderBookings() {
  const list = await api('/tutoring/bookings');
  if (!list.length) {
    panel.innerHTML = emptyBox('No sessions booked', 'Find a senior who aced the course and book an hour.', '<a href="/tutors.html" class="btn btn-primary mt-5">Find a tutor</a>');
    return;
  }
  panel.innerHTML = `<div class="grid md:grid-cols-2 gap-5">${list.map((b) => {
    const d = toDate(b.start_time);
    return `
    <article class="ticket">
      <div class="ticket-stub py-4 ${b.mode === 'online' ? 'bg-sky' : 'bg-mint'} rounded-l-[12px]">
        <span class="font-mono text-[10px] uppercase">${d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
        <span class="font-display font-black text-3xl leading-none">${d.getDate()}</span>
        <span class="font-mono text-[10px] uppercase">${d.toLocaleDateString('en-US', { month: 'short' })}</span>
      </div>
      <div class="p-4 flex-1">
        <div class="flex items-center gap-2 flex-wrap"><span class="code-stamp">${h(b.course_code)}</span>${statusChip(b.status)}</div>
        <div class="font-semibold mt-2">${h(b.course_title)} with <a class="underline" href="/user.html?id=${b.tutor_id}">${h(b.tutor_name)}</a></div>
        <div class="font-mono text-xs mt-1">${fmtDateTime(b.start_time)} · ${h(b.location)} · ${money(b.rate)}/hr</div>
        ${b.tutor_rating ? `<div class="mt-2 text-sm">You rated ${stars(b.tutor_rating, 'text-[13px]')}</div>` : ''}
        <div class="mt-3 flex gap-2 flex-wrap">
          ${b.status === 'completed' && !b.tutor_rating ? `<button class="btn btn-sm btn-yellow" data-rate="${b.id}">${icon(ICONS.star, 'w-4 h-4')} Rate tutor</button>` : ''}
          ${['requested', 'confirmed'].includes(b.status) && d > new Date() ? `<button class="btn btn-sm btn-ghost" data-cancel="${b.id}">Cancel</button>` : ''}
          <button class="btn btn-sm btn-ghost" data-chat="${b.tutor_id}">${icon(ICONS.chat, 'w-4 h-4')} Message</button>
        </div>
      </div>
    </article>`;
  }).join('')}</div>`;

  panel.onclick = async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const d = btn.dataset;
    if (d.chat) return startChat(Number(d.chat));
    if (d.cancel) {
      if (!confirm('Cancel this session?')) return;
      try { await api(`/tutoring/bookings/${d.cancel}`, { method: 'PUT', body: { action: 'cancel' } }); toast('Session cancelled'); route(); } catch (err) { toast(err.message, 'error'); }
    }
    if (d.rate) {
      const b = list.find((x) => x.id === Number(d.rate));
      const m = modal('Rate your tutor', `
        <form class="space-y-4">
          <p><b>${h(b.tutor_name)}</b> · ${h(b.course_code)} on ${fmtDate(b.start_time)}</p>
          <div><span class="label">How was the session?</span>${starPicker()}</div>
          <div><label class="label" for="rt-fb">Feedback (optional)</label><textarea id="rt-fb" name="feedback" rows="3" class="input" maxlength="500"></textarea></div>
          <button class="btn btn-primary w-full">Submit rating</button>
        </form>`);
      bindStarPicker(m.body);
      m.body.querySelector('form').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.target);
        try {
          await api(`/tutoring/bookings/${b.id}/rate`, { method: 'POST', body: { rating: Number(f.get('rating')), feedback: f.get('feedback') } });
          m.close();
          toast('Thanks! Your rating helps other students.');
          route();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  };
}

// ================================================================ wishlist
async function renderWishlist() {
  const list = await api('/wishlist');
  panel.innerHTML = list.length ? `
    <p class="text-sm text-muted mb-4">You get a notification when a seller drops the price of anything here.</p>
    <div class="grid md:grid-cols-2 lg:grid-cols-3 gap-5">${list.map((l) => `
      <article class="panel p-4 flex gap-3 items-center">
        <span class="w-14 h-14 shrink-0 rounded-lg border-2 border-ink grid place-items-center ${CATEGORY[l.category].bg}">${icon(CATEGORY[l.category].icon, 'w-6 h-6')}</span>
        <div class="flex-1 min-w-0">
          <a href="/listing.html?id=${l.id}" class="font-semibold hover:underline line-clamp-1">${h(l.title)}</a>
          <div class="font-mono text-xs text-muted">${h(l.course_code)} · ${h(l.seller_name)}</div>
          <div class="mt-1 flex items-center gap-2"><span class="font-mono font-semibold">${money(l.price)}</span>${l.status !== 'approved' ? statusChip(l.status) : ''}</div>
        </div>
        <button class="icon-btn w-9 h-9 text-coral" data-unwish="${l.id}" aria-label="Remove from wishlist">${icon(ICONS.heart, 'w-4 h-4 fill-current')}</button>
      </article>`).join('')}</div>`
    : emptyBox('Your wishlist is empty', 'Tap the heart on any listing to save it here.', '<a href="/catalog.html" class="btn mt-5">Browse</a>');
  panel.onclick = async (e) => {
    const b = e.target.closest('[data-unwish]');
    if (!b) return;
    await api(`/wishlist/${b.dataset.unwish}`, { method: 'DELETE' });
    toast('Removed');
    route();
  };
}

// ================================================================= reports
async function renderReports() {
  const list = await api('/reports/mine');
  const reasonLabel = (r) => r.replace(/_/g, ' ');
  panel.innerHTML = list.length ? card(`
    <h2 class="text-2xl font-bold">Reports and disputes</h2>
    <p class="text-sm text-muted mt-1">Reports you sent, and disputes opened on your sales.</p>
    <div class="mt-5 space-y-4">${list.map((r) => `
      <div class="border-2 border-ink rounded-xl p-4 ${r.status === 'open' ? 'bg-highlight/20' : ''}">
        <div class="flex flex-wrap items-center gap-2">
          ${statusChip(r.status)}
          <span class="chip">${r.target_type === 'order_item' ? 'Order dispute' : `${r.target_type} report`}</span>
          <span class="font-semibold">${h(r.target_label || 'Removed item')}</span>
          <span class="ml-auto font-mono text-xs text-muted">${timeAgo(r.created_at)}</span>
        </div>
        <p class="text-sm mt-2"><b class="capitalize">${h(reasonLabel(r.reason))}:</b> ${h(r.details)}</p>
        ${r.reporter_id !== user.id ? `<p class="text-xs text-muted mt-1">Opened by ${h(r.reporter_name)} on your sale.</p>` : ''}
        ${r.admin_response ? `<div class="mt-3 text-sm bg-card border-2 border-ink rounded-lg px-3 py-2"><span class="font-mono text-xs font-bold">ADMIN</span> ${h(r.admin_response)}</div>` : ''}
      </div>`).join('')}</div>`)
    : emptyBox('No reports', 'If something goes wrong with a listing, user or order, you can report it from that page.');
}

// ================================================================= profile
async function renderProfile() {
  const me = await api('/auth/me');
  setSession(getToken(), { ...getUser(), ...me });
  const idBox = {
    verified: '<div class="panel-flat bg-mint p-4"><span class="verified-stamp bg-card">✓ ID verified</span><p class="text-sm mt-2">Buyers see the verified badge on your listings and tutoring slots.</p></div>',
    pending: '<div class="panel-flat bg-highlight p-4 font-semibold">Your ID is waiting for an admin to check it.</div>',
    rejected: '<div class="panel-flat bg-coral/20 p-4"><b>Your ID was not verified.</b> Upload a clearer photo below.</div>',
    unverified: '<div class="panel-flat p-4">Upload your student ID card to get the verified badge.</div>',
  }[me.id_status];
  panel.innerHTML = `
    <div class="grid lg:grid-cols-2 gap-6 items-start">
      ${card(`
        <h2 class="text-2xl font-bold">Your profile</h2>
        <form id="profile-form" class="mt-5 space-y-4">
          <div><label class="label" for="pf-name">Name</label><input id="pf-name" name="name" class="input" required value="${h(me.name)}"></div>
          <div class="grid grid-cols-2 gap-3">
            <div><span class="label">Email</span><div class="input bg-paper/60">${h(me.email)}</div></div>
            <div><span class="label">Student ID</span><div class="input bg-paper/60 font-mono">${h(me.student_id || '-')}</div></div>
          </div>
          <div><label class="label" for="pf-phone">Phone (shown to people you trade with)</label><input id="pf-phone" name="phone" class="input" value="${h(me.phone || '')}"></div>
          <div><label class="label" for="pf-bio">Bio</label><textarea id="pf-bio" name="bio" rows="3" class="input" maxlength="300">${h(me.bio || '')}</textarea></div>
          <div class="flex gap-2"><button class="btn btn-primary">Save profile</button><a href="/user.html?id=${me.id}" class="btn">View public profile</a></div>
        </form>`)}
      <div class="space-y-6">
        ${card(`
          <h2 class="text-2xl font-bold">Student ID verification</h2>
          <div class="mt-4">${idBox}</div>
          ${me.id_status !== 'verified' ? `
          <form id="id-form" class="mt-4 flex gap-2 items-center">
            <input name="id_card" type="file" accept="image/jpeg,image/png,image/webp" class="input py-2" required aria-label="Student ID image">
            <button class="btn btn-yellow">Upload</button>
          </form>` : ''}`)}
        ${card(`
          <h2 class="text-2xl font-bold">Change password</h2>
          <form id="pw-form" class="mt-4 space-y-3">
            <input name="current" type="password" class="input" placeholder="Current password" required autocomplete="current-password" aria-label="Current password">
            <input name="next" type="password" class="input" placeholder="New password (6+ characters)" required minlength="6" autocomplete="new-password" aria-label="New password">
            <button class="btn">Update password</button>
          </form>`)}
      </div>
    </div>`;

  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      const u = await api('/auth/me', { method: 'PUT', body: { name: f.elements.namedItem('name').value, phone: f.elements.namedItem('phone').value, bio: f.elements.namedItem('bio').value } });
      setSession(getToken(), { ...getUser(), ...u });
      toast('Profile saved');
    } catch (err) { toast(err.message, 'error'); }
  });
  document.getElementById('id-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/auth/id-card', { method: 'POST', form: new FormData(e.target) });
      toast('Uploaded. An admin will verify it.');
      route();
    } catch (err) { toast(err.message, 'error'); }
  });
  document.getElementById('pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/auth/password', { method: 'PUT', body: { current: e.target.current.value, next: e.target.next.value } });
      e.target.reset();
      toast('Password updated');
    } catch (err) { toast(err.message, 'error'); }
  });
}

// ------------------------------------------------------------------ start
courses = await api('/courses');
const me = await api('/auth/me').catch(() => null);
if (me && me.id_status !== 'verified') {
  document.getElementById('id-banner').innerHTML = `
    <a href="#profile" class="mt-6 panel-flat border-dashed bg-card p-3 flex items-center gap-3 text-sm">
      <span class="verified-stamp">✓ ID</span>
      ${me.id_status === 'pending' ? 'Your student ID is being checked by an admin.' : 'Verify your student ID to get the trust badge on your listings.'}
      <span class="ml-auto font-semibold underline">${me.id_status === 'pending' ? 'View' : 'Verify now'}</span>
    </a>`;
}
route();
