import { api, renderLayout, listingCard, bindCardActions, slotTicket, CATEGORY, icon, h } from '../core.js';

renderLayout('home');

const [stats, courses, recs, slots] = await Promise.all([
  api('/stats'), api('/courses'), api('/recommendations'), api('/tutoring/slots'),
]);

// Popular course chips
document.getElementById('hot-courses').insertAdjacentHTML('beforeend',
  [...courses].sort((a, b) => b.listings - a.listings).slice(0, 5)
    .map((c) => `<a href="/catalog.html?course=${encodeURIComponent(c.code)}" class="code-stamp hover:bg-highlight">${h(c.code)}</a>`).join(''));

// Stats ticker
document.getElementById('stats-strip').innerHTML = [
  `${stats.listings} live listings`, `${stats.students} students`, `${stats.downloads} notes unlocked`, `${stats.tutors} peer tutors`, 'mock checkout · no real money',
].map((t, i) => `<span>${i ? '✦ ' : ''}${t}</span>`).join('');

// Category tiles with counts
const counts = { notes: 0, textbook: 0, hardware: 0 };
const all = await api('/listings?limit=100');
all.forEach((l) => { counts[l.category] += 1; });
const blurbs = {
  notes: 'Typed and handwritten PDFs. Preview two pages, unlock all of it instantly.',
  textbook: 'Last semester’s copies, half the bookshop price. Meet on campus.',
  hardware: 'Arduinos, breadboards, multimeters. Tested by the student who used them.',
};
document.getElementById('category-tiles').innerHTML = Object.entries(CATEGORY).map(([key, c], i) => `
  <a href="/catalog.html?category=${key}" class="panel ${c.bg} ${c.pattern} p-6 flex flex-col gap-10 transition-transform hover:-translate-y-1 hover:shadow-hard-lg ${['rotate-[-1deg]', 'rotate-[0.6deg]', 'rotate-[-0.4deg]'][i]}">
    <div class="flex items-start justify-between">
      <span class="w-14 h-14 rounded-xl bg-card border-2 border-ink grid place-items-center shadow-hard-sm">${icon(c.icon, 'w-7 h-7')}</span>
      <span class="font-mono text-sm font-semibold bg-card border-2 border-ink rounded-md px-2 py-0.5">${counts[key]} live</span>
    </div>
    <div><h3 class="text-3xl font-black">${c.label}</h3><p class="mt-2 text-sm text-ink/80 max-w-xs">${blurbs[key]}</p></div>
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
  : '<div class="empty md:col-span-2">No open tutoring slots this week. Check back soon.</div>';
