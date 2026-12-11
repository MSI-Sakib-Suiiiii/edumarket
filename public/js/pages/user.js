import { api, renderLayout, getUser, listingCard, bindCardActions, slotTicket, stars, h, fmtDate, timeAgo, qs, startChat, reportModal, fillIcons, icon, ICONS } from '../core.js';

renderLayout('');
const root = document.getElementById('profile');
const userId = Number(qs('id'));
const me = getUser();

try {
  if (!userId) throw new Error('No profile selected.');
  const [u, listings, slots, tutorReviews] = await Promise.all([
    api(`/users/${userId}`),
    api(`/listings?seller=${userId}&limit=24`),
    api('/tutoring/slots').then((all) => all.filter((s) => s.tutor_id === userId && s.status === 'open')),
    api(`/tutoring/tutors/${userId}/reviews`),
  ]);
  document.title = `${u.name} · EduMarket`;
  const initials = u.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const isMe = me && me.id === u.id;

  root.innerHTML = `
    <section class="grid md:grid-cols-[auto_1fr_auto] gap-6 items-center">
      <div class="w-28 h-28 rounded-2xl border-2 border-ink shadow-hard bg-lilac grid place-items-center font-display font-black text-5xl rotate-[-3deg]">${h(initials)}</div>
      <div>
        <div class="section-label">${h(u.department || 'Student')} · joined ${fmtDate(u.created_at)}</div>
        <h1 class="text-5xl font-black mt-1">${h(u.name)} ${u.id_status === 'verified' ? '<span class="verified-stamp align-middle text-sm">✓ ID verified</span>' : ''}</h1>
        ${u.bio ? `<p class="mt-3 text-lg max-w-2xl">${h(u.bio)}</p>` : ''}
      </div>
      <div class="flex gap-2">
        ${isMe ? '<a href="/dashboard.html#profile" class="btn">Edit profile</a>' : `
          <button class="btn btn-primary" id="msg">${icon(ICONS.chat, 'w-4 h-4')} Message</button>
          ${me ? `<button class="btn btn-ghost" id="rep" title="Report user">${icon(ICONS.flag, 'w-4 h-4')}</button>` : ''}`}
      </div>
    </section>

    <section class="mt-8 grid grid-cols-2 md:grid-cols-4 gap-4">
      ${[
        ['Seller rating', u.seller_rating ? `★ ${u.seller_rating}` : '–', `${u.seller_reviews} reviews`, 'bg-highlight'],
        ['Items sold', u.sales, 'on EduMarket', 'bg-sky'],
        ['Tutor rating', u.tutor_rating ? `★ ${u.tutor_rating}` : '–', `${tutorReviews.length} ratings`, 'bg-mint'],
        ['Sessions taught', u.sessions, 'completed', 'bg-peach'],
      ].map(([k, v, s, bg]) => `<div class="panel-flat ${bg} p-4"><div class="section-label text-ink/70">${k}</div><div class="font-display font-black text-3xl mt-1">${v}</div><div class="text-xs">${s}</div></div>`).join('')}
    </section>

    <section class="mt-12">
      <h2 class="text-3xl font-black">On the board</h2>
      <div id="u-listings" class="mt-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
        ${listings.length ? listings.map(listingCard).join('') : '<div class="empty sm:col-span-2 lg:col-span-4">No live listings right now.</div>'}
      </div>
    </section>

    ${slots.length ? `
    <section class="mt-12">
      <h2 class="text-3xl font-black">Open tutoring slots</h2>
      <div class="mt-5 grid md:grid-cols-2 gap-5">${slots.slice(0, 6).map((s) => slotTicket(s, { action: `<a href="/tutors.html?slot=${s.id}" class="btn btn-sm btn-primary mt-2">Book</a>` })).join('')}</div>
    </section>` : ''}

    <section class="mt-12 grid lg:grid-cols-2 gap-6 items-start">
      <div class="panel p-6">
        <h2 class="text-2xl font-bold">Reviews from buyers</h2>
        <div class="mt-4 space-y-4">${u.reviews.map((r) => `
          <div class="border-b border-ink/15 pb-3 last:border-0">${stars(r.rating, 'text-[14px]')}
            <div class="text-xs font-mono text-muted mt-0.5">${h(r.reviewer)} on “${h(r.title)}” · ${timeAgo(r.created_at)}</div>
            ${r.comment ? `<p class="mt-1">${h(r.comment)}</p>` : ''}</div>`).join('') || '<p class="text-muted text-sm">No reviews yet.</p>'}</div>
      </div>
      <div class="panel p-6">
        <h2 class="text-2xl font-bold">Ratings from tutoring</h2>
        <div class="mt-4 space-y-4">${tutorReviews.map((r) => `
          <div class="border-b border-ink/15 pb-3 last:border-0">${stars(r.rating, 'text-[14px]')} <span class="code-stamp ml-1">${h(r.course_code)}</span>
            <div class="text-xs font-mono text-muted mt-0.5">${h(r.student)} · ${timeAgo(r.rated_at)}</div>
            ${r.comment ? `<p class="mt-1">${h(r.comment)}</p>` : ''}</div>`).join('') || '<p class="text-muted text-sm">No tutoring ratings yet.</p>'}</div>
      </div>
    </section>`;

  bindCardActions(document.getElementById('u-listings'), listings);
  document.getElementById('msg')?.addEventListener('click', () => startChat(u.id));
  document.getElementById('rep')?.addEventListener('click', () => reportModal('user', u.id, `Report ${u.name}`));
  fillIcons(root);
} catch (err) {
  root.innerHTML = `<div class="empty"><div class="font-display text-3xl font-black text-ink">Profile not found</div><p class="mt-2">${h(err.message)}</p><a href="/catalog.html" class="btn mt-5">Browse listings</a></div>`;
}
