// Tiny month calendar used for tutoring (tutor dashboard + tutors page).
import { h, toDate, fmtTime } from './core.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * events: [{ id, start: 'YYYY-MM-DD HH:MM:SS', label, tone: 'mint'|'sky'|'highlight'|'coral'|'ink' }]
 * opts.onDay(dateKey) is called when a day is clicked; opts.onEvent(id) when an event chip is clicked.
 */
export function createCalendar(container, { events = [], onDay, onEvent, selected } = {}) {
  let view = new Date();
  view.setDate(1);
  let sel = selected || null;

  function render() {
    const first = new Date(view.getFullYear(), view.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7; // Monday first
    const start = new Date(first);
    start.setDate(first.getDate() - offset);
    const today = new Date();
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      cells.push(d);
    }
    const tone = { mint: 'bg-mint', sky: 'bg-sky', highlight: 'bg-highlight', coral: 'bg-coral text-white', ink: 'bg-ink text-white' };
    container.innerHTML = `
      <div class="panel overflow-hidden">
        <div class="flex items-center justify-between px-4 py-3 border-b-2 border-ink bg-card">
          <button class="icon-btn w-9 h-9" data-nav="-1" aria-label="Previous month">‹</button>
          <div class="font-display font-black text-2xl">${view.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</div>
          <button class="icon-btn w-9 h-9" data-nav="1" aria-label="Next month">›</button>
        </div>
        <div class="grid grid-cols-7 border-b-2 border-ink bg-ink text-paper">
          ${DAYS.map((d) => `<div class="py-1.5 text-center font-mono text-[11px] uppercase tracking-widest">${d}</div>`).join('')}
        </div>
        <div class="grid grid-cols-7 [&>*:nth-child(7n)]:border-r-0">
          ${cells.map((d) => {
            const dayEvents = events.filter((e) => sameDay(toDate(e.start), d));
            const inMonth = d.getMonth() === view.getMonth();
            const isSel = sel === dayKey(d);
            return `
              <button type="button" class="cal-cell text-left flex flex-col gap-1 ${inMonth ? 'bg-card' : 'bg-paper/60 text-muted'} ${isSel ? 'outline outline-[3px] -outline-offset-[3px] outline-chalk' : ''} hover:bg-highlight/20" data-day="${dayKey(d)}">
                <span class="font-mono text-[11px] ${sameDay(d, today) ? 'bg-coral text-white rounded px-1 font-bold' : ''}">${d.getDate()}</span>
                ${dayEvents.slice(0, 3).map((e) => `
                  <span class="block truncate rounded border-[1.5px] border-ink px-1 py-[1px] text-[10px] font-semibold ${tone[e.tone] || 'bg-card'}" data-event="${h(e.id)}" title="${h(e.label)}">${fmtTime(e.start).replace(':00', '')} ${h(e.label)}</span>`).join('')}
                ${dayEvents.length > 3 ? `<span class="text-[10px] font-mono">+${dayEvents.length - 3} more</span>` : ''}
              </button>`;
          }).join('')}
        </div>
      </div>`;
  }

  container.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { view.setMonth(view.getMonth() + Number(nav.dataset.nav)); render(); return; }
    const ev = e.target.closest('[data-event]');
    if (ev && onEvent) { onEvent(ev.dataset.event); return; }
    const day = e.target.closest('[data-day]');
    if (day) { sel = sel === day.dataset.day ? null : day.dataset.day; render(); onDay?.(sel); }
  });

  render();
  return {
    setEvents(list) { events = list; render(); },
    goTo(date) { view = new Date(date.getFullYear(), date.getMonth(), 1); render(); },
  };
}
