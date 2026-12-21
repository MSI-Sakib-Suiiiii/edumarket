import { api, renderLayout, listingCard, bindCardActions, slotTicket, CATEGORY, icon, h } from '../core.js';

renderLayout('home');

const [stats, courses, recs, slots] = await Promise.all([
  api('/stats'), api('/courses'), api('/recommendations'), api('/tutoring/slots'),
]);

// Popular course chips
document.getElementById('hot-courses').insertAdjacentHTML('beforeend',
  [...courses].sort((a, b) => b.listings - a.listings).slice(0, 5)
    .map((c) => `<a href="/catalog.html?course=${encodeURIComponent(c.code)}" class="code-stamp hover:bg-gray-200">${h(c.code)}</a>`).join(''));

// Site stats
document.getElementById('stats-strip').innerHTML = [
  [stats.listings, 'listings'], [stats.students, 'students'], [stats.downloads, 'notes downloaded'], [stats.tutors, 'tutors'],
].map(([n, t]) => `<span><b class="text-gray-900">${n}</b> ${t}</span>`).join('');

// Category tiles with counts
const counts = { notes: 0, textbook: 0, hardware: 0, ...stats.by_category };
const blurbs = {
  notes: 'PDF notes from students who took the course. You can preview the first two pages.',
  textbook: 'Used textbooks, usually much cheaper than the bookshop.',
  hardware: 'Arduino boards, breadboards, multimeters and other lab equipment.',
};
document.getElementById('category-tiles').innerHTML = Object.entries(CATEGORY).map(([key, c]) => `
  <a href="/catalog.html?category=${key}" class="panel p-5 flex gap-4 items-start hover:border-brand transition-colors">
    <span class="shrink-0 w-10 h-10 rounded-md grid place-items-center ${c.bg}">${icon(c.icon, 'w-5 h-5')}</span>
    <div>
      <h3 class="font-semibold">${c.label} <span class="text-sm font-normal text-muted">(${counts[key]})</span></h3>
      <p class="mt-1 text-sm text-muted">${blurbs[key]}</p>
    </div>
  </a>`).join('');

// Recommendations
document.getElementById('rec-reason').textContent = recs.reason;
const grid = document.getElementById('rec-grid');
grid.innerHTML = recs.items.slice(0, 8).map(listingCard).join('') || '<div class="empty col-span-full">No listings yet.</div>';
bindCardActions(grid, recs.items);

// Upcoming open tutoring slots
const open = slots.filter((s) => s.status === 'open').slice(0, 4);
document.getElementById('slot-list').innerHTML = open.length
  ? open.map((s) => slotTicket(s, { action: `<a href="/tutors.html?slot=${s.id}" class="btn btn-sm btn-primary mt-2">Book</a>` })).join('')
  : '<div class="empty md:col-span-2">No open tutoring slots right now.</div>';
