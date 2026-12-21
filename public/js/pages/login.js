import { api, renderLayout, setSession, getUser, qs, h } from '../core.js';

renderLayout('login');
if (getUser()) location.href = getUser().role === 'admin' ? '/admin.html' : '/dashboard.html';

const demos = [
  ['rafi@edumarket.test', 'Student@123', 'Rafi (seller)', 'Sells notes and lab kits, has sales charts', ''],
  ['nusrat@edumarket.test', 'Student@123', 'Nusrat (buyer)', 'Has orders, a pending meetup and a session to rate', ''],
  ['tanvir@edumarket.test', 'Student@123', 'Tanvir (tutor)', 'Publishes slots and has a booking request', ''],
  ['mim@edumarket.test', 'Student@123', 'Mim (new student)', 'ID still waiting for the admin, can only browse', ''],
];
const box = document.getElementById('demo-accounts');
box.innerHTML = demos.map(([email, pw, name, desc, cls]) => `
  <button type="button" class="btn justify-start text-left ${cls} py-3 whitespace-normal" data-email="${email}" data-pw="${pw}">
    <span><span class="block font-semibold">${h(name)}</span><span class="block font-normal text-xs text-muted">${h(desc)}</span></span>
  </button>`).join('');
const form = document.getElementById('login-form');
box.addEventListener('click', (e) => {
  const b = e.target.closest('[data-email]');
  if (!b) return;
  form.email.value = b.dataset.email;
  form.password.value = b.dataset.pw;
  form.requestSubmit();
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = document.getElementById('form-error');
  err.classList.add('hidden');
  try {
    const { token, user } = await api('/auth/login', { method: 'POST', body: { email: form.email.value, password: form.password.value } });
    setSession(token, user);
    const next = qs('next');
    location.href = next && next.startsWith('/') && !next.startsWith('//') ? next : user.role === 'admin' ? '/admin.html' : '/dashboard.html';
  } catch (ex) {
    err.textContent = ex.message;
    err.classList.remove('hidden');
  }
});
