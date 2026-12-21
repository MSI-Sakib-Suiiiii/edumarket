import {
  api, renderLayout, getUser, needsVerification, cart, cover, listingCard, bindCardActions, toast, h, money, stars, timeAgo, fmtDate,
  CATEGORY, CONDITION, icon, ICONS, statusChip, downloadFile, startChat, reportModal, qs,
} from '../core.js';

renderLayout('catalog');
const root = document.getElementById('listing-root');
const id = Number(qs('id'));
const user = getUser();

async function load() {
  let l;
  try {
    l = await api(`/listings/${id}`);
  } catch (err) {
    root.innerHTML = `<div class="empty"><div class="text-xl font-semibold text-gray-900">Listing not found</div><p class="mt-2">It may have been removed or is still waiting for approval.</p><a href="/catalog.html" class="btn mt-5">Back to the board</a></div>`;
    return;
  }
  document.title = `${l.title} · EduMarket`;
  const cat = CATEGORY[l.category];
  document.getElementById('crumbs').innerHTML = `<a href="/catalog.html" class="hover:underline">Browse</a> / <a href="/catalog.html?category=${l.category}" class="hover:underline">${cat.label}</a> / <a href="/catalog.html?course=${encodeURIComponent(l.course_code)}" class="hover:underline">${h(l.course_code)}</a>`;
  const soldOut = l.status === 'sold_out' || l.stock === 0;
  const digital = l.category === 'notes';

  const buyBox = l.is_owner ? `
      <div class="panel-flat bg-violet-100/50 p-4 text-sm">This is your listing. ${statusChip(l.status)}
        ${l.admin_note ? `<p class="mt-2"><b>Admin note:</b> ${h(l.admin_note)}</p>` : ''}
        <a href="/dashboard.html#listings" class="btn btn-sm mt-3">Manage in dashboard</a></div>`
    : digital && l.purchased ? `
      <div class="panel-flat bg-green-100 p-4 flex items-center justify-between gap-3">
        <span class="font-semibold">You own these notes.</span>
        <button class="btn btn-primary" id="download-btn">${icon(ICONS.download, 'w-4 h-4')} Download PDF</button>
      </div>`
    : soldOut ? '<div class="panel-flat bg-gray-100 p-4 font-medium">Sold out. Save it to your wishlist to hear if it comes back.</div>'
    : needsVerification() ? `
      <div class="panel-flat bg-amber-50 border-amber-200 p-4 text-sm text-amber-900">
        You can buy once an admin verifies your student ID. <a href="/dashboard.html#profile" class="font-medium underline">Check status</a>
      </div>`
    : `
      <div class="flex flex-wrap items-center gap-3">
        ${!digital && l.stock > 1 ? `<label class="flex items-center gap-2 text-sm font-semibold">Qty <input id="qty" type="number" min="1" max="${l.stock}" value="1" class="input w-20 py-2"></label>` : ''}
        <button class="btn btn-primary btn-lg" id="add-btn">${icon(ICONS.cart, 'w-5 h-5')} Add to cart</button>
        <button class="btn btn-primary btn-lg" id="buy-btn">Buy now</button>
      </div>`;

  root.innerHTML = `
    <div class="grid lg:grid-cols-[1.05fr_1fr] gap-10 items-start">
      <div class="space-y-4">
        <div class="panel overflow-hidden">${cover(l, 'lg')}</div>
        ${l.has_file && digital ? `
          <div class="panel-flat p-4 flex items-center justify-between gap-3 bg-white">
            <div class="text-sm"><div class="font-semibold">Look before you buy</div><div class="text-muted">First 2 of ${l.page_count || '?'} pages, watermarked.</div></div>
            <a class="btn" href="/api/listings/${l.id}/preview" target="_blank" rel="noopener">${icon(ICONS.eye, 'w-4 h-4')} Preview PDF</a>
          </div>` : ''}
      </div>

      <div>
        <div class="flex flex-wrap items-center gap-2">
          <a href="/catalog.html?course=${encodeURIComponent(l.course_code)}" class="code-stamp hover:bg-amber-100">${h(l.course_code)}</a>
          <span class="chip ${cat.bg}">${cat.short}</span>
          ${l.item_condition ? `<span class="chip">${CONDITION[l.item_condition]}</span>` : ''}
          ${digital ? '<span class="chip bg-green-100">Instant download</span>' : '<span class="chip bg-blue-100">Campus meetup</span>'}
        </div>
        <h1 class="text-4xl lg:text-2xl font-bold mt-4 leading-[1.02]">${h(l.title)}</h1>
        <p class="mt-2 text-muted">${h(l.course_title)}</p>
        <div class="mt-5 flex items-center gap-4 flex-wrap">
          <span class="price-tag text-xl py-1.5">${money(l.price)}</span>
          ${l.rating ? `<a href="#reviews" class="flex items-center gap-2 text-sm">${stars(l.rating)} <span class="">${l.rating} · ${l.review_count} review${l.review_count > 1 ? 's' : ''}</span></a>` : '<span class="text-sm text-muted">No reviews yet</span>'}
          ${!digital && !soldOut ? `<span class="text-sm">${l.stock} in stock</span>` : ''}
        </div>
        <div class="mt-6">${buyBox}</div>

        ${!l.is_owner ? `
        <div class="mt-4 flex flex-wrap gap-2">
          <button class="btn btn-sm ${l.wishlisted ? 'text-red-600' : ''}" id="wish-btn">${icon(ICONS.heart, `w-4 h-4 ${l.wishlisted ? 'fill-current' : ''}`)} <span>${l.wishlisted ? 'Saved' : 'Save'}</span></button>
          <button class="btn btn-sm" id="chat-btn">${icon(ICONS.chat, 'w-4 h-4')} Message seller</button>
          <button class="btn btn-sm btn-ghost text-muted" id="report-btn">${icon(ICONS.flag, 'w-4 h-4')} Report</button>
        </div>` : ''}

        <a href="/user.html?id=${l.seller.id}" class="mt-8 panel p-4 flex items-center gap-4 hover:-translate-y-0.5 transition-transform">
          <span class="w-14 h-14 rounded-full bg-brand text-white border border-gray-200 grid place-items-center font-bold text-xl">${h(l.seller.name[0])}</span>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2"><span class="font-semibold">${h(l.seller.name)}</span>${l.seller.id_status === 'verified' ? '<span class="verified-stamp">✓ ID verified</span>' : '<span class="chip text-[10px]">ID not verified</span>'}</div>
            <div class="text-xs text-muted mt-1">${h(l.seller.department)} · ${l.seller.sales} sales · ${l.seller_rating ? `★ ${l.seller_rating}` : 'no ratings'} · joined ${fmtDate(l.seller.created_at)}</div>
          </div>
          ${icon(ICONS.arrow)}
        </a>

        <section class="mt-8">
          <h2 class="text-lg font-semibold">About this ${digital ? 'PDF' : 'item'}</h2>
          <p class="mt-3 leading-relaxed whitespace-pre-line">${h(l.description)}</p>
          <p class="mt-3 text-xs text-muted">Listed ${fmtDate(l.created_at)} · ${l.views} views</p>
        </section>
      </div>
    </div>

    <div class="mt-14 grid lg:grid-cols-2 gap-8">
      <section id="qa" class="panel p-6">
        <div class="flex items-center justify-between"><h2 class="text-lg font-semibold">Questions <span class="text-base text-muted">(${l.questions.length})</span></h2></div>
        ${!l.is_owner && ['approved', 'sold_out'].includes(l.status) ? `
        <form id="ask-form" class="mt-4 flex gap-2">
          <label class="sr-only" for="question">Ask the seller</label>
          <input id="question" name="question" class="input" placeholder="Ask the seller something public…" minlength="5" maxlength="500" required>
          <button class="btn btn-primary">Ask</button>
        </form>` : ''}
        <div class="mt-5 space-y-4">
          ${l.questions.map((q) => `
            <div class="border-l-4 border-gray-200 pl-4">
              <div class="text-sm"><span class="font-bold">Q</span> ${h(q.question)}</div>
              <div class="text-[11px] text-muted mt-1">${h(q.asker)} · ${timeAgo(q.created_at)}</div>
              ${q.answer ? `<div class="mt-2 bg-amber-50 border border-gray-200 rounded-lg px-3 py-2 text-sm"><span class="font-bold">A</span> ${h(q.answer)}</div>`
                : l.is_owner ? `<form class="answer-form mt-2 flex gap-2" data-qid="${q.id}"><input name="answer" class="input py-2" placeholder="Write a public answer" required><button class="btn btn-sm btn-primary">Reply</button></form>`
                : '<div class="mt-1 text-xs text-muted italic">Waiting for the seller to answer.</div>'}
            </div>`).join('') || '<p class="text-sm text-muted">No questions yet.</p>'}
        </div>
      </section>

      <section id="reviews" class="panel p-6">
        <h2 class="text-lg font-semibold">Reviews <span class="text-base text-muted">(${l.reviews.length})</span></h2>
        <p class="text-xs text-muted mt-1">Only students who bought this can review it.</p>
        <div class="mt-5 space-y-4">
          ${l.reviews.map((r) => `
            <div class="pb-4 border-b border-gray-200 last:border-0">
              <div class="flex items-center justify-between">${stars(r.rating)}<span class="text-[11px] text-muted">${timeAgo(r.created_at)}</span></div>
              ${r.comment ? `<p class="mt-2 text-sm">${h(r.comment)}</p>` : ''}
              <div class="text-[11px] text-muted mt-1">${h(r.reviewer)} · verified purchase</div>
            </div>`).join('') || '<p class="text-sm text-muted">No reviews yet.</p>'}
        </div>
      </section>
    </div>

    <section class="mt-14" id="recs"></section>`;

  bind(l);
  loadRecs(l);
}

function bind(l) {
  const qtyVal = () => Number(document.getElementById('qty')?.value || 1);
  document.getElementById('add-btn')?.addEventListener('click', () => {
    try { cart.add(l, qtyVal()); toast('Added to cart'); } catch (err) { toast(err.message, 'error'); }
  });
  document.getElementById('buy-btn')?.addEventListener('click', () => {
    try { cart.add(l, qtyVal()); } catch (err) { if (needsVerification()) { toast(err.message, 'error'); return; } /* already in cart */ }
    location.href = '/cart.html';
  });
  document.getElementById('download-btn')?.addEventListener('click', () =>
    downloadFile(`/listings/${l.id}/download`, `${l.title}.pdf`).catch((err) => toast(err.message, 'error')));
  document.getElementById('chat-btn')?.addEventListener('click', () => startChat(l.seller.id, l.id));
  document.getElementById('report-btn')?.addEventListener('click', () => {
    if (!user) return toast('Log in to report a listing.', 'info');
    reportModal('listing', l.id, 'Report this listing');
  });
  const wish = document.getElementById('wish-btn');
  wish?.addEventListener('click', async () => {
    if (!user) return toast('Log in to save items.', 'info');
    const on = wish.classList.contains('text-red-600');
    try {
      await api(`/wishlist/${l.id}`, { method: on ? 'DELETE' : 'POST' });
      wish.classList.toggle('text-red-600', !on);
      wish.querySelector('svg').classList.toggle('fill-current', !on);
      wish.querySelector('span').textContent = on ? 'Save' : 'Saved';
      if (!on) toast('Saved. You will get a notification if the price drops.');
    } catch (err) { toast(err.message, 'error'); }
  });
  document.getElementById('ask-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!user) return toast('Log in to ask a question.', 'info');
    try {
      await api(`/listings/${l.id}/questions`, { method: 'POST', body: { question: e.target.question.value } });
      toast('Question posted. The seller gets notified.');
      load();
    } catch (err) { toast(err.message, 'error'); }
  });
  document.querySelectorAll('.answer-form').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api(`/listings/questions/${f.dataset.qid}/answer`, { method: 'POST', body: { answer: f.answer.value } });
      toast('Answer posted');
      load();
    } catch (err) { toast(err.message, 'error'); }
  }));
}

async function loadRecs(l) {
  const r = await api(`/listings/${l.id}/recommendations`);
  const box = document.getElementById('recs');
  const block = (title, sub, items) => items.length ? `
    <div class="mb-12">
      <h2 class="text-lg font-semibold mb-4">${title}</h2>
      <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">${items.map(listingCard).join('')}</div>
    </div>` : '';
  box.innerHTML = block('Students who bought this also bought', 'Recommended', r.also_bought) +
    block(`More for ${h(r.course_code)}`, 'Same course and department', r.same_course);
  bindCardActions(box, [...r.also_bought, ...r.same_course]);
}

load();
