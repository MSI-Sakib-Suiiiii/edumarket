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
    const tone = { mint: 'bg-green-100', sky: 'bg-blue-100', highlight: 'bg-amber-100', coral: 'bg-red-100 text-red-700', ink: 'bg-gray-200 text-gray-600' };
    container.innerHTML = `
      <div class="panel overflow-hidden">
        <div class="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-white">
          <button class="icon-btn w-9 h-9" data-nav="-1" aria-label="Previous month">‹</button>
          <div class="text-lg font-semibold">${view.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</div>
          <button class="icon-btn w-9 h-9" data-nav="1" aria-label="Next month">›</button>
        </div>
        <div class="grid grid-cols-7 border-b border-gray-200 bg-gray-50 text-muted">
          ${DAYS.map((d) => `<div class="py-1.5 text-center text-[11px]">${d}</div>`).join('')}
        </div>
        <div class="grid grid-cols-7 [&>*:nth-child(7n)]:border-r-0">
          ${cells.map((d) => {
            const dayEvents = events.filter((e) => sameDay(toDate(e.start), d));
            const inMonth = d.getMonth() === view.getMonth();
            const isSel = sel === dayKey(d);
            return `
              <button type="button" class="cal-cell text-left flex flex-col gap-1 ${inMonth ? 'bg-white' : 'bg-gray-50/60 text-muted'} ${isSel ? 'outline outline-[3px] -outline-offset-[3px] outline-brand' : ''} hover:bg-amber-50" data-day="${dayKey(d)}">
                <span class="text-[11px] ${sameDay(d, today) ? 'bg-brand text-white rounded-full px-1.5 font-semibold' : ''}">${d.getDate()}</span>
                ${dayEvents.slice(0, 3).map((e) => `
                  <span class="block truncate rounded border-[1.5px] border-gray-200 px-1 py-[1px] text-[10px] font-semibold ${tone[e.tone] || 'bg-white'}" data-event="${h(e.id)}" title="${h(e.label)}">${fmtTime(e.start).replace(':00', '')} ${h(e.label)}</span>`).join('')}
                ${dayEvents.length > 3 ? `<span class="text-[10px]">+${dayEvents.length - 3} more</span>` : ''}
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
