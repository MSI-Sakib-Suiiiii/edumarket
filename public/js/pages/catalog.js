import { api, renderLayout, listingCard, bindCardActions, pager, h, CATEGORY } from '../core.js';

renderLayout('catalog');

const form = document.getElementById('filter-form');
const grid = document.getElementById('grid');
const sortSel = document.getElementById('sort');
let current = [];
const PER_PAGE = 12;
const pageFromUrl = () => Math.max(parseInt(new URLSearchParams(location.search).get('page'), 10) || 1, 1);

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

// Load one page of results. Changing a filter or the sort always starts again at page 1.
async function load(page = 1, { push = false } = {}) {
  const p = readFilters();
  const urlParams = new URLSearchParams(p);
  if (page > 1) urlParams.set('page', page);
  history[push ? 'pushState' : 'replaceState'](null, '', `/catalog.html${urlParams.toString() ? `?${urlParams}` : ''}`);
  grid.innerHTML = '<div class="skeleton h-80"></div><div class="skeleton h-80"></div><div class="skeleton h-80"></div>';
  const apiParams = new URLSearchParams(p);
  apiParams.set('page', page);
  apiParams.set('per_page', PER_PAGE);
  const data = await api(`/listings?${apiParams}`);
  current = data.items;
  const cat = p.get('category');
  document.getElementById('catalog-title').textContent = p.get('course') ? `${p.get('course')} resources` : cat ? CATEGORY[cat].label : 'All listings';
  const from = (data.page - 1) * data.per_page + 1;
  document.getElementById('result-count').textContent = data.total <= data.per_page
    ? `${data.total} listing${data.total === 1 ? '' : 's'} found`
    : `Showing ${from}–${from + current.length - 1} of ${data.total} listings`;
  document.getElementById('pager').innerHTML = pager(data);
  grid.innerHTML = current.length ? current.map(listingCard).join('') : `
    <div class="empty sm:col-span-2 xl:col-span-3">
      <div class="text-lg font-semibold text-gray-900">Nothing pinned here yet.</div>
      <p class="mt-2">Try another course or clear a filter. Got notes for this course? <a class="underline font-semibold text-gray-900" href="/dashboard.html#listings">Sell them.</a></p>
    </div>`;
  const labels = { q: 'Search', category: 'Type', dept: 'Dept', course: 'Course', min: 'Min ৳', max: 'Max ৳', rating: 'Rating ≥' };
  document.getElementById('active-filters').innerHTML = [...p].filter(([k]) => labels[k])
    .map(([k, v]) => `<button class="chip bg-amber-100 hover:bg-red-600 hover:text-white" data-clear="${k}">${labels[k]}: ${h(v)} ✕</button>`).join('');
}

form.addEventListener('submit', (e) => { e.preventDefault(); load(); document.getElementById('filters').classList.add('hidden', 'md:block'); });
form.addEventListener('change', (e) => { if (e.target.type === 'radio' || e.target.tagName === 'SELECT') load(); });
document.getElementById('reset-btn').addEventListener('click', () => setTimeout(() => { fillCourses(''); load(); }, 0));
sortSel.addEventListener('change', () => load());
document.getElementById('active-filters').addEventListener('click', (e) => {
  const k = e.target.closest('[data-clear]')?.dataset.clear;
  if (!k) return;
  if (k === 'category') form.querySelector('[name=category][value=""]').checked = true;
  else form[k].value = '';
  load();
});
document.getElementById('filter-toggle').addEventListener('click', () => document.getElementById('filters').classList.toggle('hidden'));
bindCardActions(grid, { find: (fn) => current.find(fn) });
document.getElementById('pager').addEventListener('click', (e) => {
  const n = Number(e.target.closest('[data-page]')?.dataset.page);
  if (!n) return;
  load(n, { push: true });
  document.getElementById('catalog-title').scrollIntoView({ behavior: 'smooth' });
});
// Back and forward buttons move between pages.
window.addEventListener('popstate', () => load(pageFromUrl()));

load(pageFromUrl());
