import {
  api, renderLayout, requireLogin, getToken, toast, modal, h, money, fmtDate, fmtDateTime, timeAgo, CATEGORY, CONDITION,
  statusChip, fillIcons, pager, startChat,
} from '../core.js';

requireLogin('admin');
renderLayout('admin');

const panel = document.getElementById('panel');
let charts = [];
const TABS = { overview, listings, verify, sellers, reports, users, orders };
const REASONS = { scam: 'Scam', wrong_item: 'Wrong item', not_delivered: 'Not delivered', poor_quality: 'Poor quality', copyright: 'Copyright', abusive: 'Abusive', other: 'Other' };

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
  refreshCounts();
}
window.addEventListener('hashchange', route);
panel.addEventListener('click', (e) => {
  const b = e.target.closest('[data-msg]');
  if (!b) return;
  e.stopImmediatePropagation();
  startChat(Number(b.dataset.msg));
}, true);

async function refreshCounts() {
  const s = await api('/admin/stats').catch(() => null);
  if (!s) return;
  const counts = { listings: s.listings.pending || 0, verify: Number(s.users.pending_ids || 0), sellers: Number(s.users.pending_sellers || 0), reports: s.reports.open };
  document.querySelectorAll('[data-count]').forEach((el) => {
    const n = counts[el.dataset.count];
    el.innerHTML = n ? `<span class="ml-1 bg-red-600 text-white text-[10px] font-bold rounded-full px-1.5">${n}</span>` : '';
  });
}

const noteBox = (label, placeholder, required = true) => `
  <form class="space-y-3"><div><label class="label" for="nb">${label}</label>
  <textarea id="nb" name="note" rows="3" class="input" ${required ? 'required minlength="3"' : ''} maxlength="255" placeholder="${placeholder}"></textarea></div>
  <button class="btn btn-primary w-full">Save</button></form>`;

function askNote(title, label, placeholder, required = true) {
  return new Promise((resolve) => {
    const m = modal(title, noteBox(label, placeholder, required));
    m.body.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      m.close();
      resolve(e.target.note.value);
    });
  });
}

// ---------------------------------------------------------------- overview
async function overview() {
  const s = await api('/admin/stats');
  const tiles = [
    ['Students', s.users.total, 'bg-blue-100', `${s.users.suspended || 0} suspended`, '#users'],
    ['Live listings', s.listings.approved || 0, 'bg-green-100', `${s.listings.pending || 0} waiting for review`, '#listings'],
    ['Order value', money(s.orders.gmv), 'bg-amber-100', `${s.orders.total} orders · ${s.orders.disputed || 0} disputed`, '#orders'],
    ['Open reports', s.reports.open, 'bg-orange-100', `${s.users.pending_ids || 0} ID checks waiting`, '#reports'],
  ];
  panel.innerHTML = `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-5">
      ${tiles.map(([k, v, bg, sub, href]) => `
        <a href="${href}" class="panel p-5 hover:border-brand transition-colors">
          <div class="text-sm text-muted">${k}</div>
          <div class="text-2xl font-semibold mt-1">${v}</div>
          <div class="text-xs text-muted mt-1">${sub}</div>
        </a>`).join('')}
    </div>
    <div class="mt-6 grid lg:grid-cols-[1.6fr_1fr] gap-6">
      <div class="panel p-6"><h2 class="text-lg font-semibold">Orders, last 30 days</h2><div class="h-72 mt-4"><canvas id="c-daily" aria-label="Orders per day chart"></canvas></div></div>
      <div class="panel p-6"><h2 class="text-lg font-semibold">Live listings by type</h2><div class="h-72 mt-4"><canvas id="c-cat" aria-label="Listings by category chart"></canvas></div></div>
    </div>
    <div class="mt-6 panel p-6 flex flex-wrap items-center gap-4">
      <span class="font-semibold">Upcoming tutoring:</span>
      <span class="chip bg-green-100">${s.tutoring.slots || 0} slots</span><span class="chip bg-blue-100">${s.tutoring.booked || 0} booked</span>
    </div>`;
  if (!window.Chart) return;
  Chart.defaults.font.family = 'system-ui, sans-serif';
  Chart.defaults.color = '#6B7280';
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const row = s.daily.find((x) => String(x.day).slice(0, 10) === key);
    days.push({ label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), orders: row ? row.orders : 0, gmv: row ? Number(row.gmv) : 0 });
  }
  charts.push(new Chart(document.getElementById('c-daily'), {
    type: 'bar',
    data: {
      labels: days.map((d) => d.label),
      datasets: [{ label: 'Orders', data: days.map((d) => d.orders), backgroundColor: '#3B82F6', borderRadius: 4, borderSkipped: false }],
    },
    options: {
      maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { afterLabel: (ctx) => `Value: ৳${days[ctx.dataIndex].gmv}` } } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#F3F4F6' }, border: { display: false } }, x: { grid: { display: false }, ticks: { maxTicksLimit: 8 }, border: { display: false } } },
    },
  }));
  charts.push(new Chart(document.getElementById('c-cat'), {
    type: 'doughnut',
    data: {
      labels: s.by_category.map((c) => CATEGORY[c.category].label),
      datasets: [{ data: s.by_category.map((c) => c.n), backgroundColor: s.by_category.map((c) => CATEGORY[c.category].hex), borderColor: '#fff', borderWidth: 2 }],
    },
    options: { maintainAspectRatio: false, cutout: '58%', plugins: { legend: { position: 'bottom' } } },
  }));
}

// ---------------------------------------------------------- listing queue
let listingPage = 1;
async function listings() {
  const status = sessionStorage.getItem('adm_ls') || 'pending';
  const data = await api(`/admin/listings?status=${status}&page=${listingPage}`);
  const rows = data.items;
  listingPage = data.page;
  panel.innerHTML = `
    <div class="flex gap-2 flex-wrap mb-5" id="ls-filter">
      ${['pending', 'approved', 'flagged', 'rejected', 'all'].map((s) => `<button class="chip ${s === status ? 'bg-brand text-white border-brand' : ''}" data-ls="${s}">${s}</button>`).join('')}
    </div>
    ${rows.length ? `<div class="space-y-4">${rows.map((l) => `
      <article class="panel p-5 grid md:grid-cols-[1fr_auto] gap-4">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">${statusChip(l.status)}<span class="chip ${CATEGORY[l.category].bg}">${CATEGORY[l.category].short}</span><span class="code-stamp">${h(l.course_code)}</span>
            <span class="text-xs text-muted">${timeAgo(l.created_at)}</span></div>
          <a href="/listing.html?id=${l.id}" class="block text-xl font-bold mt-2 hover:underline">${h(l.title)}</a>
          <p class="text-sm mt-1 line-clamp-3">${h(l.description)}</p>
          <div class="text-xs mt-2">${money(l.price)} · ${l.category === 'notes' ? `${l.page_count || '?'} page PDF` : `${CONDITION[l.item_condition] || ''} · stock ${l.stock}`} · seller ${h(l.seller_name)} ${l.seller_id_status === 'verified' ? '<span class="verified-stamp">✓ ID</span>' : `(${l.seller_id_status})`}</div>
          ${l.admin_note ? `<div class="mt-2 text-xs bg-red-50 border border-red-200 rounded px-2 py-1"><b>Note:</b> ${h(l.admin_note)}</div>` : ''}
          ${l.has_file ? `<div class="mt-2 text-xs text-muted">${l.file_views ? `File opened ${l.file_views} time${l.file_views > 1 ? 's' : ''}, last by ${h(l.last_viewed_by)} ${timeAgo(l.last_viewed_at)} · <button class="text-brand hover:underline" data-log="${l.id}" data-title="${h(l.title)}">Access log</button>` : '<span class="text-amber-700">File not checked yet. Open it before approving.</span>'}</div>` : ''}
        </div>
        <div class="flex md:flex-col gap-2 md:items-stretch">
          ${l.has_file ? `<button class="btn btn-sm" data-file="${l.id}" data-title="${h(l.title)}">${'<span data-icon="eye" data-icon-class="w-4 h-4"></span>'} Check PDF</button>` : ''}
          <button class="btn btn-sm" data-msg="${l.seller_id}">${'<span data-icon="chat" data-icon-class="w-4 h-4"></span>'} Message seller</button>
          ${l.status !== 'approved' ? `<button class="btn btn-sm btn-primary" data-act="approve" data-id="${l.id}">Approve</button>` : ''}
          ${l.status === 'pending' ? `<button class="btn btn-sm" data-act="reject" data-id="${l.id}">Reject</button>` : ''}
          ${l.status === 'approved' ? `<button class="btn btn-sm btn-coral" data-act="flag" data-id="${l.id}">Flag and hide</button>` : ''}
        </div>
      </article>`).join('')}</div>${pager(data)}` : `<div class="empty">No ${status === 'all' ? '' : status} listings.</div>`}`;

  panel.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ls) { sessionStorage.setItem('adm_ls', b.dataset.ls); listingPage = 1; return route(); }
    if (b.dataset.page) { listingPage = Number(b.dataset.page); await route(); return window.scrollTo({ top: 0, behavior: 'smooth' }); }
    try {
      if (b.dataset.file) return await reviewFile(b.dataset.file, b.dataset.title);
      if (b.dataset.log) return await fileLog(b.dataset.log, b.dataset.title);
      const act = b.dataset.act;
      if (!act) return;
      let note = '';
      if (act === 'reject') note = await askNote('Reject listing', 'Tell the seller why', 'e.g. The PDF is a scanned copy of a published textbook.');
      if (act === 'flag') note = await askNote('Flag listing', 'Reason (shown to the seller)', 'e.g. Reported as copied notes, hidden while we check.');
      await api(`/admin/listings/${b.dataset.id}`, { method: 'PUT', body: { action: act, note } });
      toast({ approve: 'Approved and live', reject: 'Rejected, seller notified', flag: 'Flagged and hidden' }[act]);
      route();
    } catch (err) { toast(err.message, 'error'); }
  };
}

// Open an uploaded PDF inside the page (not saved to the admin's computer).
// The server logs each view and notifies the seller.
async function reviewFile(listingId, title) {
  const res = await fetch(`/api/admin/listings/${listingId}/file`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not open the file.');
  const url = URL.createObjectURL(await res.blob());
  const m = modal(`Reviewing: ${title}`, `
    <p class="text-sm text-muted mb-3">The seller has been notified that you are checking this file, and this view is logged. Use it only to check the listing against the seller agreement.</p>
    <iframe src="${url}#toolbar=0" title="PDF under review" class="w-full h-[70vh] border border-gray-200 rounded-md"></iframe>`, { wide: true });
  new MutationObserver((_, obs) => { if (!document.body.contains(m.el)) { URL.revokeObjectURL(url); obs.disconnect(); route(); } })
    .observe(document.body, { childList: true });
}

async function fileLog(listingId, title) {
  const rows = await api(`/admin/listings/${listingId}/file-log`);
  modal(`File access log: ${title}`, rows.length ? `
    <table class="table"><thead><tr><th>Admin</th><th>Opened</th></tr></thead>
    <tbody>${rows.map((r) => `<tr><td>${h(r.admin_name)}</td><td>${fmtDateTime(r.created_at)}</td></tr>`).join('')}</tbody></table>`
    : '<p class="text-sm text-muted">Nobody has opened this file yet.</p>');
}

// ------------------------------------------------------------- ID checks
const SELL_LABEL = { notes: 'Digital notes', textbook: 'Textbooks', hardware: 'Lab hardware', tutoring: 'Peer tutoring' };
let sellerFilter = 'pending';

async function sellers() {
  const { terms_version: current, terms, requests } = await api(`/admin/seller-requests?status=${sellerFilter}`);
  panel.innerHTML = `
    <div class="flex flex-wrap gap-2 mb-5">
      ${['pending', 'approved', 'rejected', 'revoked', 'all'].map((st) => `<button class="chip ${st === sellerFilter ? 'bg-brand text-white border-brand' : ''}" data-sf="${st}">${st}</button>`).join('')}
    </div>
    ${requests.length ? `<div class="grid lg:grid-cols-2 gap-5">${requests.map((r) => `
      <article class="panel p-5">
        <div class="flex items-start justify-between gap-3">
          <div><div class="text-lg font-semibold"><a class="hover:underline" href="/user.html?id=${r.user_id}">${h(r.name)}</a></div>
            <div class="text-xs text-muted mt-1">${h(r.student_id || '-')} · ${h(r.department || '')} · ${h(r.email)}</div></div>
          ${statusChip(r.status)}
        </div>
        <dl class="mt-4 text-sm grid grid-cols-[130px_1fr] gap-x-3 gap-y-1.5">
          <dt class="text-muted">Student ID</dt><dd>${statusChip(r.id_status)}</dd>
          <dt class="text-muted">Wants to sell</dt><dd>${r.sells.split(',').map((x) => SELL_LABEL[x] || x).join(', ')}</dd>
          <dt class="text-muted">Phone</dt><dd>${h(r.phone)}</dd>
          ${r.about ? `<dt class="text-muted">About</dt><dd>${h(r.about)}</dd>` : ''}
          <dt class="text-muted">File review</dt><dd>${r.review_consent ? '<span class="text-green-700">Consent given</span>' : '<span class="text-amber-700">Not given (older agreement)</span>'}</dd>
          <dt class="text-muted">Signature</dt><dd><span class="italic">${h(r.signature_name)}</span></dd>
          <dt class="text-muted">Signed</dt><dd>${fmtDateTime(r.created_at)} · agreement ${h(r.terms_version)}${r.terms_version !== current ? ' <span class="text-amber-700">(older version)</span>' : ''}</dd>
          ${r.reviewed_at ? `<dt class="text-muted">Reviewed</dt><dd>${fmtDateTime(r.reviewed_at)}${r.reviewed_by_name ? ` by ${h(r.reviewed_by_name)}` : ''}</dd>` : ''}
          ${r.admin_note ? `<dt class="text-muted">Admin note</dt><dd>${h(r.admin_note)}</dd>` : ''}
        </dl>
        <details class="mt-3"><summary class="cursor-pointer text-sm text-brand">Agreement the student accepted</summary>
          <ol class="mt-3 space-y-2 text-xs list-decimal pl-5">${terms.map((t) => `<li><b>${h(t.title)}.</b> ${h(t.text)}</li>`).join('')}</ol>
        </details>
        <div class="mt-4 flex flex-wrap gap-2">
          <button class="btn btn-sm" data-msg="${r.user_id}">${'<span data-icon="chat" data-icon-class="w-4 h-4"></span>'} Message</button>
          ${r.status === 'pending' ? `<button class="btn btn-primary btn-sm" data-approve="${r.id}" ${r.id_status !== 'verified' ? 'disabled title="Verify the student ID first"' : ''}>Approve</button><button class="btn btn-sm" data-sreject="${r.id}">Reject</button>` : ''}
          ${r.status === 'approved' ? `<button class="btn btn-sm btn-ghost text-red-600" data-revoke="${r.id}">Revoke selling rights</button>` : ''}
        </div>
      </article>`).join('')}</div>` : `<div class="empty">No ${sellerFilter === 'all' ? '' : sellerFilter} seller requests.</div>`}`;

  panel.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.sf) { sellerFilter = b.dataset.sf; route(); return; }
    try {
      if (b.dataset.approve) {
        await api(`/admin/seller-requests/${b.dataset.approve}`, { method: 'PUT', body: { decision: 'approved' } });
        toast('Approved. The student can now sell.');
      } else if (b.dataset.sreject) {
        const note = await askNote('Reject seller request', 'Reason (shown to the student)', 'e.g. Please describe what you plan to sell.');
        await api(`/admin/seller-requests/${b.dataset.sreject}`, { method: 'PUT', body: { decision: 'rejected', note } });
        toast('Rejected, student notified');
      } else if (b.dataset.revoke) {
        const note = await askNote('Revoke selling rights', 'Reason (shown to the student)', 'e.g. Repeated copyright violations.');
        await api(`/admin/seller-requests/${b.dataset.revoke}`, { method: 'PUT', body: { decision: 'revoked', note } });
        toast('Selling rights revoked. Their listings are hidden.');
      } else return;
      route();
    } catch (err) { toast(err.message, 'error'); }
  };
}

async function verify() {
  const rows = await api('/admin/verifications');
  panel.innerHTML = rows.length ? `<div class="grid md:grid-cols-2 gap-5">${rows.map((u) => `
    <article class="panel p-5">
      <div class="flex items-start justify-between gap-3">
        <div><div class="text-xl font-bold">${h(u.name)}</div>
          <div class="text-xs mt-1">${h(u.student_id || '-')} · ${h(u.department || '')} · ${h(u.email)}</div></div>
        ${statusChip(u.id_status)}
      </div>
      <div class="mt-4 rounded-xl border border-gray-200 bg-gray-50 grid place-items-center min-h-48 overflow-hidden" data-idimg="${u.id}"><span class="text-sm text-muted">Loading ID card…</span></div>
      <p class="help mt-2">Check that the name and student ID match the account.</p>
      <div class="mt-3 flex gap-2"><button class="btn btn-primary btn-sm" data-verify="${u.id}">Verify</button><button class="btn btn-sm" data-reject="${u.id}">Reject</button><button class="btn btn-sm" data-msg="${u.id}">${'<span data-icon="chat" data-icon-class="w-4 h-4"></span>'} Message</button></div>
    </article>`).join('')}</div>` : '<div class="empty">No ID cards waiting. Nice.</div>';

  // ID images are private, so fetch them with the token and show as blob URLs.
  rows.forEach(async (u) => {
    const box = panel.querySelector(`[data-idimg="${u.id}"]`);
    try {
      const res = await fetch(`/api/admin/users/${u.id}/id-card`, { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      box.innerHTML = `<img src="${url}" alt="Student ID card of ${h(u.name)}" class="max-h-72 w-full object-contain">`;
    } catch { box.innerHTML = '<span class="text-sm text-red-600">Could not load the image.</span>'; }
  });

  panel.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.dataset.verify) {
        await api(`/admin/users/${b.dataset.verify}/verify`, { method: 'PUT', body: { decision: 'verified' } });
        toast('Verified');
      } else if (b.dataset.reject) {
        const note = await askNote('Reject ID', 'Reason (shown to the student)', 'e.g. The photo is blurry, the ID number is not readable.');
        await api(`/admin/users/${b.dataset.reject}/verify`, { method: 'PUT', body: { decision: 'rejected', note } });
        toast('Rejected, student notified');
      } else return;
      route();
    } catch (err) { toast(err.message, 'error'); }
  };
}

// --------------------------------------------------------------- reports
async function reports() {
  const status = sessionStorage.getItem('adm_rp') || 'open';
  const rows = await api(`/admin/reports?status=${status}`);
  panel.innerHTML = `
    <div class="flex gap-2 flex-wrap mb-5">
      ${['open', 'resolved', 'dismissed', 'all'].map((s) => `<button class="chip ${s === status ? 'bg-brand text-white border-brand' : ''}" data-rp="${s}">${s}</button>`).join('')}
    </div>
    ${rows.length ? `<div class="space-y-4">${rows.map((r) => {
      const [itemStatus, amount, seller, orderId] = (r.order_info || '').split('|');
      const link = r.target_type === 'listing' ? `/listing.html?id=${r.target_id}` : r.target_type === 'user' ? `/user.html?id=${r.target_id}` : null;
      return `
      <article class="panel p-5 ${r.target_type === 'order_item' ? 'border-l-4 border-l-red-500' : ''}">
        <div class="flex items-center gap-2 flex-wrap">
          ${statusChip(r.status)}
          <span class="chip ${r.target_type === 'order_item' ? 'bg-red-50 text-red-700 border-red-200' : ''}">${r.target_type === 'order_item' ? 'Order dispute' : `${r.target_type} report`}</span>
          <span class="chip">${REASONS[r.reason]}</span>
          <span class="ml-auto text-xs text-muted">#${r.id} · ${fmtDateTime(r.created_at)}</span>
        </div>
        <div class="mt-2 text-lg font-bold">${link ? `<a class="hover:underline" href="${link}">${h(r.target_label || 'Removed')}</a>` : h(r.target_label || 'Removed')}</div>
        ${r.order_info ? `<div class="text-xs mt-1">Order #${h(orderId)} · ${money(amount)} · seller ${h(seller)} · item ${h(itemStatus.replace(/_/g, ' '))}</div>` : ''}
        <p class="text-sm mt-2">“${h(r.details || 'No details')}” <span class="text-muted">by ${h(r.reporter_name)}</span></p>
        ${r.admin_response ? `<div class="mt-3 text-sm bg-white border border-gray-200 rounded-lg px-3 py-2"><span class="text-xs font-bold">${h(r.resolved_by_name || 'ADMIN')}</span> ${h(r.admin_response)}</div>` : ''}
        <div class="mt-4 flex flex-wrap gap-2">
          ${r.status === 'open' ? `<button class="btn btn-sm btn-primary" data-handle="${r.id}">Handle</button>` : ''}
          ${r.chat_id || r.status === 'open' ? `<button class="btn btn-sm" data-gchat="${r.id}">${'<span data-icon="chat" data-icon-class="w-4 h-4"></span>'} ${r.chat_id ? 'Open group chat' : `Start group chat with ${r.target_type === 'order_item' ? 'buyer and seller' : 'everyone involved'}`}</button>` : ''}
        </div>
      </article>`;
    }).join('')}</div>` : `<div class="empty">No ${status === 'all' ? '' : status} reports.</div>`}`;

  panel.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.rp) { sessionStorage.setItem('adm_rp', b.dataset.rp); route(); return; }
    if (b.dataset.gchat) {
      api(`/chat/report/${b.dataset.gchat}`, { method: 'POST' })
        .then(({ id }) => { location.href = `/messages.html?c=${id}`; })
        .catch((err) => toast(err.message, 'error'));
      return;
    }
    if (!b.dataset.handle) return;
    const r = rows.find((x) => x.id === Number(b.dataset.handle));
    const actions = [['none', 'No extra action']];
    if (r.target_type === 'order_item') actions.push(['refund', 'Refund the buyer (cancel the item)']);
    if (r.target_type === 'listing') actions.push(['hide_listing', 'Hide the listing']);
    actions.push(['suspend_user', r.target_type === 'user' ? 'Suspend this user' : 'Suspend the seller']);
    const m = modal(`Handle ${r.target_type === 'order_item' ? 'dispute' : 'report'} #${r.id}`, `
      <form class="space-y-4">
        <p class="text-sm"><b>${h(REASONS[r.reason])}</b> about <b>${h(r.target_label || 'removed item')}</b>: “${h(r.details || '')}”</p>
        <fieldset><legend class="label">Decision</legend>
          <div class="flex gap-2">
            <label class="chip cursor-pointer has-[:checked]:bg-green-100"><input type="radio" name="status" value="resolved" checked class="accent-blue-600"> Resolve</label>
            <label class="chip cursor-pointer has-[:checked]:bg-gray-100"><input type="radio" name="status" value="dismissed" class="accent-blue-600"> Dismiss</label>
          </div></fieldset>
        <div><label class="label" for="hd-act">Action</label><select id="hd-act" name="action" class="input">${actions.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>
          <p class="help">Refunds are simulated: the item is cancelled and stock goes back.</p></div>
        <div><label class="label" for="hd-resp">Response to the people involved</label><textarea id="hd-resp" name="response" rows="3" class="input" required minlength="5" maxlength="500" placeholder="e.g. Seller did not show up twice, buyer refunded."></textarea></div>
        <button class="btn btn-primary w-full">Close ${r.target_type === 'order_item' ? 'dispute' : 'report'}</button>
      </form>`);
    const f = m.body.querySelector('form');
    f.addEventListener('change', () => { f.elements.namedItem('action').disabled = f.elements.namedItem('status').value === 'dismissed'; });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        await api(`/admin/reports/${r.id}`, { method: 'PUT', body: { status: f.elements.namedItem('status').value, response: f.elements.namedItem('response').value, action: f.elements.namedItem('status').value === 'dismissed' ? 'none' : f.elements.namedItem('action').value } });
        m.close();
        toast('Closed. Everyone involved was notified.');
        route();
      } catch (err) { toast(err.message, 'error'); }
    });
  };
}

// ----------------------------------------------------------------- users
async function users(q = '', page = 1) {
  const data = await api(`/admin/users?q=${encodeURIComponent(q)}&page=${page}`);
  const rows = data.items;
  panel.innerHTML = `
    <form id="user-search" class="flex gap-2 mb-5 max-w-md"><input name="q" class="input" placeholder="Search name, email or student ID" value="${h(q)}" aria-label="Search users"><button class="btn">Search</button></form>
    <p class="text-sm text-muted mb-3">${data.total} account${data.total === 1 ? '' : 's'}${data.pages > 1 ? `, page ${data.page} of ${data.pages}` : ''}</p>
    <div class="panel p-2 overflow-x-auto">
      <table class="table">
        <thead><tr><th>Name</th><th>Student ID</th><th>Dept</th><th>ID check</th><th>Seller</th><th>Listings</th><th>Orders</th><th>Status</th><th></th></tr></thead>
        <tbody>${rows.map((u) => `
          <tr>
            <td><div class="font-semibold">${u.role === 'student' ? `<a class="hover:underline" href="/user.html?id=${u.id}">${h(u.name)}</a>` : h(u.name)}</div><div class="text-[11px] text-muted">${h(u.email)}</div></td>
            <td class="text-xs">${h(u.student_id || '-')}</td><td>${h(u.department || '-')}</td>
            <td>${u.role === 'admin' ? '<span class="chip">admin</span>' : statusChip(u.id_status)}</td>
            <td>${u.role === 'admin' ? '' : u.seller_status === 'none' ? '<span class="text-xs text-muted">buyer only</span>' : statusChip(u.seller_status)}</td>
            <td class="">${u.listings}</td><td class="">${u.orders}</td>
            <td>${statusChip(u.status)}</td>
            <td class="text-right whitespace-nowrap">${u.role === 'student' && u.status === 'active' ? `<button class="btn btn-sm" data-msg="${u.id}">${'<span data-icon="chat" data-icon-class="w-4 h-4"></span>'} Message</button>` : ''} ${u.role === 'student' ? `<button class="btn btn-sm ${u.status === 'active' ? 'btn-ghost text-red-600' : ''}" data-status="${u.status === 'active' ? 'suspended' : 'active'}" data-id="${u.id}">${u.status === 'active' ? 'Suspend' : 'Reactivate'}</button>` : ''}</td>
          </tr>`).join('')}</tbody>
      </table>
    </div>${pager(data)}`;
  fillIcons(panel);
  document.getElementById('user-search').addEventListener('submit', (e) => { e.preventDefault(); users(e.target.q.value); });
  panel.onclick = async (e) => {
    const pg = e.target.closest('[data-page]');
    if (pg) { await users(q, Number(pg.dataset.page)); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const b = e.target.closest('[data-status]');
    if (!b) return;
    if (b.dataset.status === 'suspended' && !confirm('Suspend this account? They will be signed out and their listings stay hidden from new buyers.')) return;
    try {
      await api(`/admin/users/${b.dataset.id}/status`, { method: 'PUT', body: { status: b.dataset.status } });
      toast(b.dataset.status === 'active' ? 'Reactivated' : 'Suspended');
      users(q, data.page);
    } catch (err) { toast(err.message, 'error'); }
  };
}

// ---------------------------------------------------------------- orders
async function orders() {
  const rows = await api('/admin/orders');
  panel.innerHTML = `
    <div class="panel p-2 overflow-x-auto">
      <table class="table">
        <thead><tr><th>Order</th><th>Buyer</th><th>Items</th><th>Payment</th><th>Status</th><th class="text-right">Total</th></tr></thead>
        <tbody>${rows.map((o) => `
          <tr><td class="">#${o.id}<div class="text-[11px] text-muted">${fmtDate(o.created_at)}</div></td><td>${h(o.buyer_name)}</td><td class="">${o.items}</td>
            <td class="text-xs">${h(o.payment_method)}<div class="normal-case text-muted">${h(o.payment_ref)}</div></td><td>${statusChip(o.status)}</td><td class="text-right">${money(o.total)}</td></tr>`).join('')}</tbody>
      </table>
    </div>`;
}

// ----------------------------------------------------------- add a course
document.getElementById('add-course').addEventListener('click', () => {
  const m = modal('Add a course', `
    <form class="space-y-4">
      <div class="grid grid-cols-2 gap-3">
        <div><label class="label" for="cc-code">Code</label><input id="cc-code" name="code" class="input" required placeholder="CSE 421"></div>
        <div><label class="label" for="cc-dept">Department</label><input id="cc-dept" name="department" class="input" required placeholder="CSE" maxlength="10"></div>
      </div>
      <div><label class="label" for="cc-title">Title</label><input id="cc-title" name="title" class="input" required placeholder="Computer Networks"></div>
      <button class="btn btn-primary w-full">Add course</button>
    </form>`);
  m.body.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      await api('/admin/courses', { method: 'POST', body: { code: f.code.value, title: f.elements.namedItem('title').value, department: f.department.value } });
      m.close();
      toast('Course added. Students can list under it now.');
    } catch (err) { toast(err.message, 'error'); }
  });
});

route();
