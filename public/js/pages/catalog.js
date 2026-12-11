import { api, renderLayout, listingCard, bindCardActions, h, CATEGORY } from '../core.js';

renderLayout('catalog');

const form = document.getElementById('filter-form');
const grid = document.getElementById('grid');
const sortSel = document.getElementById('sort');
let current = [];

const courses = await api('/courses');
const depts = [...new Set(courses.map((c) => c.department))];
form.dept.insertAdjacentHTML('beforeend', depts.map((d) => `<option>${h(d)}</option>`).join(''));
function fillCourses(dept) {
  form.course.innerHTML = '<option value="">All courses</option>' + courses
    .filter((c) => !dept || c.department === dept)
    .map((c) => `<option value="${h(c.code)}">${h(c.code)} · ${h(c.title)}</option>`).join('');
}
fillCourses('');

// URL -> form
const params = new URLSearchParams(location.search);
for (const [k, v] of params) {
  if (k === 'sort') sortSel.value = v;
  else if (k === 'category') form.querySelector(`[name=category][value="${CSS.escape(v)}"]`)?.click();
  else if (form[k]) form[k].value = v;
}
if (params.get('dept')) fillCourses(params.get('dept'));
if (params.get('course')) form.course.value = params.get('course');

form.dept.addEventListener('change', () => fillCourses(form.dept.value));

function readFilters() {
  const p = new URLSearchParams();
  new FormData(form).forEach((v, k) => { if (v) p.set(k, v); });
  if (sortSel.value !== 'new') p.set('sort', sortSel.value);
  return p;
}

async function load() {
  const p = readFilters();
  history.replaceState(null, '', `/catalog.html${p.toString() ? `?${p}` : ''}`);
  grid.innerHTML = '<div class="skeleton h-80"></div><div class="skeleton h-80"></div><div class="skeleton h-80"></div>';
  current = await api(`/listings?${p}`);
  const cat = p.get('category');
  document.getElementById('catalog-title').textContent = p.get('course') ? `${p.get('course')} resources` : cat ? CATEGORY[cat].label : 'Browse everything';
  document.getElementById('result-count').textContent = `${current.length} listing${current.length === 1 ? '' : 's'} on the board`;
  grid.innerHTML = current.length ? current.map(listingCard).join('') : `
    <div class="empty sm:col-span-2 xl:col-span-3">
      <div class="font-display text-2xl font-bold text-ink">Nothing pinned here yet.</div>
      <p class="mt-2">Try another course or clear a filter. Got notes for this course? <a class="underline font-semibold text-ink" href="/dashboard.html#listings">Sell them.</a></p>
    </div>`;
  const labels = { q: 'Search', category: 'Type', dept: 'Dept', course: 'Course', min: 'Min ৳', max: 'Max ৳', rating: 'Rating ≥' };
  document.getElementById('active-filters').innerHTML = [...p].filter(([k]) => labels[k])
    .map(([k, v]) => `<button class="chip bg-highlight hover:bg-coral hover:text-white" data-clear="${k}">${labels[k]}: ${h(v)} ✕</button>`).join('');
}

form.addEventListener('submit', (e) => { e.preventDefault(); load(); document.getElementById('filters').classList.add('hidden', 'md:block'); });
form.addEventListener('change', (e) => { if (e.target.type === 'radio' || e.target.tagName === 'SELECT') load(); });
document.getElementById('reset-btn').addEventListener('click', () => setTimeout(() => { fillCourses(''); load(); }, 0));
sortSel.addEventListener('change', load);
document.getElementById('active-filters').addEventListener('click', (e) => {
  const k = e.target.closest('[data-clear]')?.dataset.clear;
  if (!k) return;
  if (k === 'category') form.querySelector('[name=category][value=""]').checked = true;
  else form[k].value = '';
  load();
});
document.getElementById('filter-toggle').addEventListener('click', () => document.getElementById('filters').classList.toggle('hidden'));
bindCardActions(grid, { find: (fn) => current.find(fn) });

load();
