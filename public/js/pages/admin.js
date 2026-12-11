import {
  api, renderLayout, requireLogin, getToken, toast, modal, h, money, fmtDate, fmtDateTime, timeAgo, CATEGORY, CONDITION,
  statusChip, downloadFile, fillIcons,
} from '../core.js';

requireLogin('admin');
renderLayout('admin');

const panel = document.getElementById('panel');
let charts = [];
const TABS = { overview, listings, verify, reports, users, orders };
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

async function refreshCounts() {
  const s = await api('/admin/stats').catch(() => null);
  if (!s) return;
  const counts = { listings: s.listings.pending || 0, verify: Number(s.users.pending_ids || 0), reports: s.reports.open };
  document.querySelectorAll('[data-count]').forEach((el) => {
    const n = counts[el.dataset.count];
    el.innerHTML = n ? `<span class="ml-1 bg-coral text-white text-[10px] font-bold rounded-full px-1.5 border-2 border-ink">${n}</span>` : '';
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
    ['Students', s.users.total, 'bg-sky', `${s.users.suspended || 0} suspended`, '#users'],
    ['Live listings', s.listings.approved || 0, 'bg-mint', `${s.listings.pending || 0} waiting for review`, '#listings'],
    ['Order value', money(s.orders.gmv), 'bg-highlight', `${s.orders.total} orders · ${s.orders.disputed || 0} disputed`, '#orders'],
    ['Open reports', s.reports.open, 'bg-peach', `${s.users.pending_ids || 0} ID checks waiting`, '#reports'],
  ];
  panel.innerHTML = `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-5">
      ${tiles.map(([k, v, bg, sub, href]) => `
        <a href="${href}" class="panel ${bg} p-5 hover:-translate-y-0.5 transition-transform">
          <div class="section-label text-ink/70">${k}</div>
          <div class="font-display font-black text-4xl mt-2">${v}</div>
          <div class="text-xs mt-1">${sub}</div>
        </a>`).join('')}
    </div>
    <div class="mt-6 grid lg:grid-cols-[1.6fr_1fr] gap-6">
      <div class="panel p-6"><h2 class="text-2xl font-bold">Orders, last 30 days</h2><div class="h-72 mt-4"><canvas id="c-daily" aria-label="Orders per day chart"></canvas></div></div>
      <div class="panel p-6"><h2 class="text-2xl font-bold">Live listings by type</h2><div class="h-72 mt-4"><canvas id="c-cat" aria-label="Listings by category chart"></canvas></div></div>
    </div>
    <div class="mt-6 panel p-6 flex flex-wrap items-center gap-4">
      <span class="font-semibold">Upcoming tutoring:</span>
      <span class="chip bg-mint">${s.tutoring.slots || 0} slots</span><span class="chip bg-sky">${s.tutoring.booked || 0} booked</span>
    </div>`;
  if (!window.Chart) return;
  Chart.defaults.font.family = '"IBM Plex Mono", monospace';
  Chart.defaults.color = '#161616';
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
      datasets: [{ label: 'Orders', data: days.map((d) => d.orders), backgroundColor: '#A9CFE8', borderColor: '#161616', borderWidth: 2, borderRadius: 4, borderSkipped: false }],
    },
    options: {
      maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { afterLabel: (ctx) => `Value: ৳${days[ctx.dataIndex].gmv}` } } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: 'rgba(22,22,22,.1)' }, border: { color: '#161616', width: 2 } }, x: { grid: { display: false }, ticks: { maxTicksLimit: 8 }, border: { color: '#161616', width: 2 } } },
    },
  }));
  charts.push(new Chart(document.getElementById('c-cat'), {
    type: 'doughnut',
    data: {
      labels: s.by_category.map((c) => CATEGORY[c.category].label),
      datasets: [{ data: s.by_category.map((c) => c.n), backgroundColor: s.by_category.map((c) => CATEGORY[c.category].hex), borderColor: '#161616', borderWidth: 2 }],
    },
    options: { maintainAspectRatio: false, cutout: '58%', plugins: { legend: { position: 'bottom' } } },
  }));
}

// ---------------------------------------------------------- listing queue
async function listings() {
  const status = sessionStorage.getItem('adm_ls') || 'pending';
  const rows = await api(`/admin/listings?status=${status}`);
  panel.innerHTML = `
    <div class="flex gap-2 flex-wrap mb-5" id="ls-filter">
      ${['pending', 'approved', 'flagged', 'rejected', 'all'].map((s) => `<button class="chip ${s === status ? 'bg-ink text-white' : ''}" data-ls="${s}">${s}</button>`).join('')}
    </div>
    ${rows.length ? `<div class="space-y-4">${rows.map((l) => `
      <article class="panel p-5 grid md:grid-cols-[1fr_auto] gap-4">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">${statusChip(l.status)}<span class="chip ${CATEGORY[l.category].bg}">${CATEGORY[l.category].short}</span><span class="code-stamp">${h(l.course_code)}</span>
            <span class="font-mono text-xs text-muted">${timeAgo(l.created_at)}</span></div>
          <a href="/listing.html?id=${l.id}" class="block font-display text-xl font-bold mt-2 hover:underline">${h(l.title)}</a>
          <p class="text-sm mt-1 line-clamp-3">${h(l.description)}</p>
          <div class="font-mono text-xs mt-2">${money(l.price)} · ${l.category === 'notes' ? `${l.page_count || '?'} page PDF` : `${CONDITION[l.item_condition] || ''} · stock ${l.stock}`} · seller ${h(l.seller_name)} ${l.seller_id_status === 'verified' ? '<span class="verified-stamp">✓ ID</span>' : `(${l.seller_id_status})`}</div>
          ${l.admin_note ? `<div class="mt-2 text-xs bg-coral/10 border-2 border-coral rounded px-2 py-1"><b>Note:</b> ${h(l.admin_note)}</div>` : ''}
        </div>
        <div class="flex md:flex-col gap-2 md:items-stretch">
          ${l.has_file ? `<button class="btn btn-sm" data-file="${l.id}" data-title="${h(l.title)}">${'<span data-icon="download" data-icon-class="w-4 h-4"></span>'} Check PDF</button>` : ''}
          ${l.status !== 'approved' ? `<button class="btn btn-sm btn-primary" data-act="approve" data-id="${l.id}">Approve</button>` : ''}
          ${l.status === 'pending' ? `<button class="btn btn-sm" data-act="reject" data-id="${l.id}">Reject</button>` : ''}
          ${l.status === 'approved' ? `<button class="btn btn-sm btn-coral" data-act="flag" data-id="${l.id}">Flag and hide</button>` : ''}
        </div>
      </article>`).join('')}</div>` : `<div class="empty">No ${status === 'all' ? '' : status} listings.</div>`}`;

  panel.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ls) { sessionStorage.setItem('adm_ls', b.dataset.ls); return route(); }
    try {
      if (b.dataset.file) return await downloadFile(`/listings/${b.dataset.file}/download`, `${b.dataset.title}.pdf`);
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

// ------------------------------------------------------------- ID checks
async function verify() {
  const rows = await api('/admin/verifications');
  panel.innerHTML = rows.length ? `<div class="grid md:grid-cols-2 gap-5">${rows.map((u) => `
    <article class="panel p-5">
      <div class="flex items-start justify-between gap-3">
        <div><div class="font-display text-xl font-bold">${h(u.name)}</div>
          <div class="font-mono text-xs mt-1">${h(u.student_id || '-')} · ${h(u.department || '')} · ${h(u.email)}</div></div>
        ${statusChip(u.id_status)}
      </div>
      <div class="mt-4 rounded-xl border-2 border-ink bg-paper grid place-items-center min-h-48 overflow-hidden" data-idimg="${u.id}"><span class="text-sm text-muted">Loading ID card…</span></div>
      <p class="help mt-2">Check that the name and student ID match the account.</p>
      <div class="mt-3 flex gap-2"><button class="btn btn-primary btn-sm" data-verify="${u.id}">Verify</button><button class="btn btn-sm" data-reject="${u.id}">Reject</button></div>
    </article>`).join('')}</div>` : '<div class="empty">No ID cards waiting. Nice.</div>';

  // ID images are private, so fetch them with the token and show as blob URLs.
  rows.forEach(async (u) => {
    const box = panel.querySelector(`[data-idimg="${u.id}"]`);
    try {
      const res = await fetch(`/api/admin/users/${u.id}/id-card`, { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      box.innerHTML = `<img src="${url}" alt="Student ID card of ${h(u.name)}" class="max-h-72 w-full object-contain">`;
    } catch { box.innerHTML = '<span class="text-sm text-coral">Could not load the image.</span>'; }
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
      ${['open', 'resolved', 'dismissed', 'all'].map((s) => `<button class="chip ${s === status ? 'bg-ink text-white' : ''}" data-rp="${s}">${s}</button>`).join('')}
    </div>
    ${rows.length ? `<div class="space-y-4">${rows.map((r) => {
      const [itemStatus, amount, seller, orderId] = (r.order_info || '').split('|');
      const link = r.target_type === 'listing' ? `/listing.html?id=${r.target_id}` : r.target_type === 'user' ? `/user.html?id=${r.target_id}` : null;
      return `
      <article class="panel p-5 ${r.target_type === 'order_item' ? 'border-l-[6px] border-l-coral' : ''}">
        <div class="flex items-center gap-2 flex-wrap">
          ${statusChip(r.status)}
          <span class="chip ${r.target_type === 'order_item' ? 'bg-coral text-white' : ''}">${r.target_type === 'order_item' ? 'Order dispute' : `${r.target_type} report`}</span>
          <span class="chip">${REASONS[r.reason]}</span>
          <span class="ml-auto font-mono text-xs text-muted">#${r.id} · ${fmtDateTime(r.created_at)}</span>
        </div>
        <div class="mt-2 font-display text-lg font-bold">${link ? `<a class="hover:underline" href="${link}">${h(r.target_label || 'Removed')}</a>` : h(r.target_label || 'Removed')}</div>
        ${r.order_info ? `<div class="font-mono text-xs mt-1">Order #${h(orderId)} · ${money(amount)} · seller ${h(seller)} · item ${h(itemStatus.replace(/_/g, ' '))}</div>` : ''}
        <p class="text-sm mt-2">“${h(r.details || 'No details')}” <span class="text-muted">by ${h(r.reporter_name)}</span></p>
        ${r.admin_response ? `<div class="mt-3 text-sm bg-card border-2 border-ink rounded-lg px-3 py-2"><span class="font-mono text-xs font-bold">${h(r.resolved_by_name || 'ADMIN')}</span> ${h(r.admin_response)}</div>` : ''}
        ${r.status === 'open' ? `<div class="mt-4"><button class="btn btn-sm btn-primary" data-handle="${r.id}">Handle</button></div>` : ''}
      </article>`;
    }).join('')}</div>` : `<div class="empty">No ${status === 'all' ? '' : status} reports.</div>`}`;

  panel.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.rp) { sessionStorage.setItem('adm_rp', b.dataset.rp); route(); return; }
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
            <label class="chip cursor-pointer has-[:checked]:bg-mint"><input type="radio" name="status" value="resolved" checked class="accent-ink"> Resolve</label>
            <label class="chip cursor-pointer has-[:checked]:bg-ink/10"><input type="radio" name="status" value="dismissed" class="accent-ink"> Dismiss</label>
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
async function users(q = '') {
  const rows = await api(`/admin/users?q=${encodeURIComponent(q)}`);
  panel.innerHTML = `
    <form id="user-search" class="flex gap-2 mb-5 max-w-md"><input name="q" class="input" placeholder="Search name, email or student ID" value="${h(q)}" aria-label="Search users"><button class="btn">Search</button></form>
    <div class="panel p-2 overflow-x-auto">
      <table class="table">
        <thead><tr><th>Name</th><th>Student ID</th><th>Dept</th><th>ID check</th><th>Listings</th><th>Orders</th><th>Status</th><th></th></tr></thead>
        <tbody>${rows.map((u) => `
          <tr>
            <td><div class="font-semibold">${u.role === 'student' ? `<a class="hover:underline" href="/user.html?id=${u.id}">${h(u.name)}</a>` : h(u.name)}</div><div class="font-mono text-[11px] text-muted">${h(u.email)}</div></td>
            <td class="font-mono text-xs">${h(u.student_id || '-')}</td><td>${h(u.department || '-')}</td>
            <td>${u.role === 'admin' ? '<span class="chip">admin</span>' : statusChip(u.id_status)}</td>
            <td class="font-mono">${u.listings}</td><td class="font-mono">${u.orders}</td>
            <td>${statusChip(u.status)}</td>
            <td class="text-right">${u.role === 'student' ? `<button class="btn btn-sm ${u.status === 'active' ? 'btn-ghost text-coral' : ''}" data-status="${u.status === 'active' ? 'suspended' : 'active'}" data-id="${u.id}">${u.status === 'active' ? 'Suspend' : 'Reactivate'}</button>` : ''}</td>
          </tr>`).join('')}</tbody>
      </table>
    </div>`;
  document.getElementById('user-search').addEventListener('submit', (e) => { e.preventDefault(); users(e.target.q.value); });
  panel.onclick = async (e) => {
    const b = e.target.closest('[data-status]');
    if (!b) return;
    if (b.dataset.status === 'suspended' && !confirm('Suspend this account? They will be signed out and their listings stay hidden from new buyers.')) return;
    try {
      await api(`/admin/users/${b.dataset.id}/status`, { method: 'PUT', body: { status: b.dataset.status } });
      toast(b.dataset.status === 'active' ? 'Reactivated' : 'Suspended');
      users(q);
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
          <tr><td class="font-mono">#${o.id}<div class="text-[11px] text-muted">${fmtDate(o.created_at)}</div></td><td>${h(o.buyer_name)}</td><td class="font-mono">${o.items}</td>
            <td class="font-mono text-xs uppercase">${h(o.payment_method)}<div class="normal-case text-muted">${h(o.payment_ref)}</div></td><td>${statusChip(o.status)}</td><td class="font-mono text-right">${money(o.total)}</td></tr>`).join('')}</tbody>
      </table>
    </div>`;
}

// ----------------------------------------------------------- add a course
document.getElementById('add-course').addEventListener('click', () => {
  const m = modal('Add a course', `
    <form class="space-y-4">
      <div class="grid grid-cols-2 gap-3">
        <div><label class="label" for="cc-code">Code</label><input id="cc-code" name="code" class="input font-mono" required placeholder="CSE 421"></div>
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
