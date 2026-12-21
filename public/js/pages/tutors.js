import { api, renderLayout, getUser, needsVerification, verifyMessage, slotTicket, modal, toast, h, fmtDateTime, stars, timeAgo, qs, toDate, fillIcons } from '../core.js';
import { createCalendar } from '../calendar.js';

renderLayout('tutors');
const me = getUser();
const form = document.getElementById('slot-filters');
const list = document.getElementById('slot-list');
const clearBtn = document.getElementById('clear-day');
let slots = [];
let day = null;

const courses = await api('/courses');
const depts = [...new Set(courses.map((c) => c.department))].sort();
form.course.insertAdjacentHTML('beforeend', courses.map((c) => `<option value="${h(c.code)}">${h(c.code)} · ${h(c.title)}</option>`).join(''));
form.dept.insertAdjacentHTML('beforeend', depts.map((d) => `<option>${h(d)}</option>`).join(''));
const params = new URLSearchParams(location.search);
['course', 'dept', 'mode'].forEach((k) => { if (params.get(k)) form[k].value = params.get(k); });

const cal = createCalendar(document.getElementById('cal'), {
  onDay: (key) => { day = key; renderList(); },
  onEvent: (sid) => openSlot(Number(sid)),
});

async function load() {
  const q = new URLSearchParams();
  if (form.course.value) q.set('course', form.course.value);
  if (form.dept.value) q.set('dept', form.dept.value);
  const all = await api(`/tutoring/slots?${q}`);
  slots = form.mode.value ? all.filter((s) => s.mode === form.mode.value) : all;
  cal.setEvents(slots.map((s) => ({ id: s.id, start: s.start_time, label: s.course_code, tone: s.status !== 'open' ? 'ink' : s.mode === 'online' ? 'sky' : 'mint' })));
  renderList();
  const url = new URL(location);
  ['course', 'dept', 'mode'].forEach((k) => (form[k].value ? url.searchParams.set(k, form[k].value) : url.searchParams.delete(k)));
  history.replaceState(null, '', url);
}

function renderList() {
  const shown = day ? slots.filter((s) => s.start_time.startsWith(day)) : slots;
  document.getElementById('list-title').textContent = day ? `Slots on ${toDate(`${day} 00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}` : 'Upcoming slots';
  clearBtn.classList.toggle('hidden', !day);
  list.innerHTML = shown.length
    ? shown.slice(0, 30).map((s) => slotTicket(s, {
      action: s.status === 'open'
        ? (me && me.id === s.tutor_id ? '<span class="block text-xs text-muted mt-2">Your slot</span>' : `<button class="btn btn-sm btn-primary mt-2" data-book="${s.id}">Book</button>`)
        : '<span class="block text-xs text-muted mt-2">Taken</span>',
    })).join('')
    : `<div class="empty">${day ? 'No slots that day. Try another date.' : 'No upcoming slots match these filters.'}</div>`;
  fillIcons(list);
}

function openSlot(slotId) {
  const s = slots.find((x) => x.id === slotId);
  if (!s) return;
  if (s.status !== 'open') { toast('That slot is already taken.', 'error'); return; }
  if (!me) { location.href = `/login.html?next=${encodeURIComponent(`/tutors.html?slot=${slotId}`)}`; return; }
  if (me.role === 'admin') { toast('Admins cannot book tutoring.', 'error'); return; }
  if (needsVerification(me)) { toast(verifyMessage(me), 'error'); return; }
  if (me.id === s.tutor_id) { toast('This is your own slot.', 'error'); return; }
  const m = modal('Book this session', `
    <div class="space-y-5">
      ${slotTicket(s)}
      <form class="space-y-4">
        <div><label class="label" for="bk-note">What do you need help with? (optional)</label>
          <textarea id="bk-note" name="note" rows="3" class="input" maxlength="300" placeholder="e.g. Normalization and BCNF questions from last year's final"></textarea></div>
        <p class="help">${h(s.tutor_name)} confirms the request, then you can chat to sort out details. Payment is between you and the tutor, at the session.</p>
        <button class="btn btn-primary w-full">Request ${fmtDateTime(s.start_time)}</button>
      </form>
      <div>
        <h3 class="font-sans font-bold text-sm">What students said about ${h(s.tutor_name.split(' ')[0])}</h3>
        <div id="tutor-reviews" class="mt-2 space-y-3 text-sm"><div class="skeleton h-12"></div></div>
      </div>
    </div>`, { wide: true });
  api(`/tutoring/tutors/${s.tutor_id}/reviews`).then((rows) => {
    m.body.querySelector('#tutor-reviews').innerHTML = rows.slice(0, 4).map((r) => `
      <div class="border-b border-gray-200 pb-2 last:border-0">${stars(r.rating, 'text-[13px]')} <span class="code-stamp ml-1">${h(r.course_code)}</span>
        ${r.comment ? `<p class="mt-1">${h(r.comment)}</p>` : ''}<div class="text-[11px] text-muted">${h(r.student)} · ${timeAgo(r.rated_at)}</div></div>`).join('')
      || '<p class="text-muted">No ratings yet.</p>';
  });
  m.body.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api(`/tutoring/slots/${s.id}/book`, { method: 'POST', body: { note: e.target.note.value } });
      m.close();
      toast(`Requested. ${s.tutor_name.split(' ')[0]} will confirm soon.`);
      load();
    } catch (err) { toast(err.message, 'error'); }
  });
}

form.addEventListener('change', () => { day = null; load(); });
clearBtn.addEventListener('click', () => { day = null; load(); });
list.addEventListener('click', (e) => {
  const b = e.target.closest('[data-book]');
  if (b) openSlot(Number(b.dataset.book));
});

await load();
const deep = Number(qs('slot'));
if (deep) {
  const s = slots.find((x) => x.id === deep);
  if (s) { cal.goTo(toDate(s.start_time)); openSlot(deep); }
}
