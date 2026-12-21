import { api, renderLayout, setSession, getUser } from '../core.js';

renderLayout('register');
if (getUser()) location.href = '/dashboard.html';

const form = document.getElementById('register-form');
const depts = await api('/auth/departments');
form.department.innerHTML = depts.map((d) => `<option>${d}</option>`).join('');
form.id_card.addEventListener('change', () => {
  document.getElementById('id-name').textContent = form.id_card.files[0]?.name || 'Choose a JPG, PNG or WEBP';
});
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = document.getElementById('form-error');
  err.classList.add('hidden');
  if (!form.id_card.files.length) {
    err.textContent = 'Please choose a photo of your student ID card.';
    err.classList.remove('hidden');
    return;
  }
  try {
    const { token, user } = await api('/auth/register', { method: 'POST', form: new FormData(form) });
    setSession(token, user);
    location.href = '/dashboard.html';
  } catch (ex) {
    err.textContent = ex.message;
    err.classList.remove('hidden');
  }
});
