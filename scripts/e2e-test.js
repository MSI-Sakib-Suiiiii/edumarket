/*
 * End-to-end API test for EduMarket.
 * Walks through every role (guest, buyer, seller, tutor, admin) against a running server
 * with freshly seeded data. It changes data, so run `npm run db:setup` again afterwards.
 *
 *   npm run db:setup && npm start      (in one terminal)
 *   npm run test:e2e                   (in another)
 */
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { PDFDocument } = require('pdf-lib');

const BASE = process.env.TEST_URL || `http://localhost:${process.env.PORT || 3000}`;
let passed = 0;
let failed = 0;

function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  \x1b[32m✓\x1b[0m ${name}`); } else { failed++; console.log(`  \x1b[31m✗ ${name}\x1b[0m ${extra}`); }
}
const section = (t) => console.log(`\n\x1b[1m${t}\x1b[0m`);

async function call(method, url, { token, body, form, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + url, { method, headers, body: payload });
  if (raw) return res;
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : await res.text();
  return { status: res.status, data };
}
const get = (url, opts) => call('GET', url, opts);
const post = (url, body, opts = {}) => call('POST', url, { ...opts, body });
const put = (url, body, opts = {}) => call('PUT', url, { ...opts, body });

async function login(email, password = 'Student@123') {
  const r = await post('/api/auth/login', { email, password });
  if (r.status !== 200) throw new Error(`Login failed for ${email}: ${JSON.stringify(r.data)}`);
  return r.data;
}

// Minimal Socket.io client over the built-in WebSocket (Engine.IO v4 protocol).
function socketClient(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${BASE.replace('http', 'ws')}/socket.io/?EIO=4&transport=websocket`);
    const events = [];
    const waiters = [];
    const timer = setTimeout(() => reject(new Error('socket timeout')), 5000);
    ws.onmessage = ({ data }) => {
      if (data.startsWith('0')) ws.send(`40${JSON.stringify({ token })}`);
      else if (data === '2') ws.send('3');
      else if (data.startsWith('40')) {
        clearTimeout(timer);
        resolve({
          events,
          emit: (name, payload) => ws.send(`42${JSON.stringify([name, payload])}`),
          waitFor: (name, ms = 3000) => new Promise((res, rej) => {
            const found = events.find((e) => e[0] === name);
            if (found) return res(found[1]);
            const t = setTimeout(() => rej(new Error(`no ${name} event`)), ms);
            waiters.push({ name, res: (v) => { clearTimeout(t); res(v); } });
          }),
          close: () => ws.close(),
        });
      } else if (data.startsWith('44')) { clearTimeout(timer); reject(new Error(`socket refused: ${data}`)); }
      else if (data.startsWith('42')) {
        const [name, payload] = JSON.parse(data.slice(2));
        events.push([name, payload]);
        waiters.filter((w) => w.name === name).forEach((w) => w.res(payload));
      }
    };
    ws.onerror = () => reject(new Error('socket error'));
  });
}

async function main() {
  console.log(`Testing ${BASE}`);
  const health = await get('/api/health').catch(() => null);
  if (!health || health.status !== 200) {
    console.error('Server is not running. Start it with `npm start` first.');
    process.exit(1);
  }

  // ------------------------------------------------------------------ guest
  section('Guest');
  const home = await get('/');
  check('home page loads', home.status === 200 && home.data.includes('EduMarket'));
  const all = await get('/api/listings');
  check('catalog lists only approved listings', all.status === 200 && all.data.length > 0 && all.data.every((l) => l.status === 'approved'));
  const byCourse = await get('/api/listings?course=CSE%20221&category=notes');
  check('filter by course and type works', byCourse.data.length > 0 && byCourse.data.every((l) => l.course_code === 'CSE 221' && l.category === 'notes'));
  const cheap = await get('/api/listings?max=200&sort=price_asc');
  check('price filter and sort work', cheap.data.every((l, i, a) => l.price <= 200 && (i === 0 || a[i - 1].price <= l.price)));
  const detail = await get('/api/listings/1');
  check('listing detail has seller, Q&A and reviews', detail.status === 200 && detail.data.seller && Array.isArray(detail.data.questions) && Array.isArray(detail.data.reviews));
  const preview = await call('GET', '/api/listings/1/preview', { raw: true });
  const previewPdf = await PDFDocument.load(Buffer.from(await preview.arrayBuffer()));
  check('watermarked preview is a 2-page PDF', preview.status === 200 && previewPdf.getPageCount() === 2);
  const blocked = await get('/api/listings/1/download');
  check('full PDF needs login', blocked.status === 401);
  const recs = await get('/api/listings/1/recommendations');
  check('listing recommendations returned', recs.status === 200 && Array.isArray(recs.data.same_course));
  const slots = await get('/api/tutoring/slots');
  check('public tutoring slots listed', slots.status === 200 && slots.data.length > 0);
  check('pending listing hidden from guests', (await get('/api/listings/15')).status === 404);
  check('admin API refuses guests', (await get('/api/admin/stats')).status === 401);

  // -------------------------------------------------------------- register
  section('Register a new student');
  const stamp = Date.now().toString().slice(-6);
  const form = new FormData();
  form.append('name', 'Test Student');
  form.append('email', `test${stamp}@edumarket.test`);
  form.append('password', 'Test@1234');
  form.append('student_id', `2026${stamp}`);
  form.append('department', 'CSE');
  form.append('id_card', new Blob([fs.readFileSync(path.join(__dirname, '..', 'public', 'img', 'favicon.svg'))], { type: 'image/png' }), 'id.png');
  const reg = await call('POST', '/api/auth/register', { form });
  check('register with ID card returns token, ID pending', reg.status === 201 && reg.data.token && reg.data.user.id_status === 'pending');
  const dupe = await call('POST', '/api/auth/register', { form });
  check('duplicate email is refused', dupe.status === 409);
  const bad = await post('/api/auth/login', { email: 'rafi@edumarket.test', password: 'wrong' });
  check('wrong password is refused', bad.status === 401);

  const admin = (await login('admin@edumarket.test', 'Admin@123')).token;
  const rafi = await login('rafi@edumarket.test');
  const nusrat = await login('nusrat@edumarket.test');
  const tanvir = await login('tanvir@edumarket.test');
  const R = rafi.token;
  const N = nusrat.token;
  const T = tanvir.token;

  // ---------------------------------------------------- seller: new listing
  section('Seller (Rafi) lists notes, admin approves');
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 4; i++) pdf.addPage().drawText(`Test page ${i + 1}`, { x: 50, y: 700 });
  const lf = new FormData();
  lf.append('category', 'notes');
  lf.append('title', 'E2E Test DBMS Quick Notes');
  lf.append('course_code', 'CSE 221');
  lf.append('description', 'Four pages of quick revision notes made by the e2e test.');
  lf.append('price', '90');
  lf.append('file', new Blob([await pdf.save()], { type: 'application/pdf' }), 'notes.pdf');
  const created = await call('POST', '/api/listings', { token: R, form: lf });
  const newId = created.data.id;
  const own = await get(`/api/listings/${newId}`, { token: R });
  check('listing created as pending with the page count read from the PDF', created.status === 201 && created.data.status === 'pending' && own.data.page_count === 4, JSON.stringify(own.data).slice(0, 200));
  const fake = new FormData();
  ['category', 'title', 'course_code', 'description', 'price'].forEach((k) => fake.append(k, lf.get(k)));
  fake.append('file', new Blob(['not a pdf'], { type: 'application/pdf' }), 'fake.pdf');
  check('fake PDF is refused', (await call('POST', '/api/listings', { token: R, form: fake })).status === 400);
  const queue = await get('/api/admin/listings?status=pending', { token: admin });
  check('admin sees it in the queue', queue.data.some((l) => l.id === newId));
  check('students cannot use admin API', (await get('/api/admin/stats', { token: N })).status === 403);
  const appr = await put(`/api/admin/listings/${newId}`, { action: 'approve' }, { token: admin });
  check('admin approves listing', appr.status === 200 && appr.data.status === 'approved');
  check('reject needs a reason', (await put('/api/admin/listings/16', { action: 'reject' }, { token: admin })).status === 400);
  const rafiNotes = await get('/api/notifications', { token: R });
  check('seller notified about approval', rafiNotes.data.items.some((n) => n.message.includes('E2E Test DBMS')));

  // ----------------------------------------------------- buyer: wishlist + Q&A
  section('Buyer (Nusrat): wishlist, price drop, Q&A');
  check('add to wishlist', (await post(`/api/wishlist/${newId}`, {}, { token: N })).status < 300);
  const fd = new FormData();
  fd.append('price', '75');
  ['title', 'course_code', 'description'].forEach((k) => fd.append(k, lf.get(k)));
  fd.append('category', 'notes');
  const edit = await call('PUT', `/api/listings/${newId}`, { token: R, form: fd });
  check('seller lowers the price (no content change, stays live)', edit.status === 200 && edit.data.status === 'approved', JSON.stringify(edit.data));
  const nNotes = await get('/api/notifications', { token: N });
  check('wishlister gets a price-drop notification', nNotes.data.items.some((n) => n.type === 'price_drop' && n.message.includes('E2E Test')));
  const q = await post(`/api/listings/${newId}/questions`, { question: 'Does it cover normalization up to BCNF?' }, { token: N });
  check('buyer asks a question', q.status === 201);
  const ans = await post(`/api/listings/questions/${q.data.id}/answer`, { answer: 'Yes, 1NF to BCNF with examples.' }, { token: R });
  check('seller answers it', ans.status === 200);
  check('only the seller can answer', (await post(`/api/listings/questions/${q.data.id}/answer`, { answer: 'hack' }, { token: N })).status === 404);

  // --------------------------------------------------------- buyer: checkout
  section('Buyer: mock checkout, instant unlock, meetup, review, invoice');
  check('cannot buy own listing', (await post('/api/orders', { items: [{ listing_id: newId }], payment_method: 'cash' }, { token: R })).status === 400);
  check('wallet number is validated', (await post('/api/orders', { items: [{ listing_id: newId }], payment_method: 'bkash', payer_phone: '123' }, { token: N })).status === 400);
  const order = await post('/api/orders', { items: [{ listing_id: newId }, { listing_id: 13, qty: 1 }], payment_method: 'bkash', payer_phone: '01711000000' }, { token: N });
  check('multi-item order placed', order.status === 201 && order.data.payment_ref.startsWith('EM-MOCK'), JSON.stringify(order.data));
  const mine = await get('/api/orders/mine', { token: N });
  const o = mine.data.find((x) => x.id === order.data.order_id);
  const digital = o.items.find((i) => i.listing_id === newId);
  const meetup = o.items.find((i) => i.listing_id === 13);
  check('notes unlocked instantly', digital.status === 'unlocked');
  check('hardware waits for a meetup', meetup.status === 'awaiting_meetup');
  check('stock went to zero, listing sold out', (await get('/api/listings/13', { token: R })).data.status === 'sold_out');
  const dl = await call('GET', `/api/listings/${newId}/download`, { token: N, raw: true });
  check('buyer downloads the full PDF', dl.status === 200 && (await PDFDocument.load(Buffer.from(await dl.arrayBuffer()))).getPageCount() === 4);
  check('someone who did not buy cannot download', (await get(`/api/listings/${newId}/download`, { token: T })).status === 403);
  check('cannot buy the same notes twice', (await post('/api/orders', { items: [{ listing_id: newId }], payment_method: 'cash' }, { token: N })).status === 400);
  check('buyer cannot confirm before a meetup is set', (await put(`/api/orders/items/${meetup.id}/confirm`, {}, { token: N })).status === 400);
  const when = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 16);
  check('seller sets the meetup', (await put(`/api/orders/items/${meetup.id}/meetup`, { location: 'Library gate', time: when }, { token: R })).status === 200);
  check('buyer confirms the meetup', (await put(`/api/orders/items/${meetup.id}/confirm`, {}, { token: N })).status === 200);
  const after = (await get('/api/orders/mine', { token: N })).data.find((x) => x.id === order.data.order_id);
  check('order completed after all items are done', after.status === 'completed');
  check('buyer reviews the notes', (await post(`/api/orders/items/${digital.id}/review`, { rating: 5, comment: 'Clear and short, great for revision.' }, { token: N })).status === 201);
  check('only one review per item', (await post(`/api/orders/items/${digital.id}/review`, { rating: 4 }, { token: N })).status === 400);
  const inv = await call('GET', `/api/orders/${order.data.order_id}/invoice`, { token: N, raw: true });
  check('PDF invoice downloads', inv.status === 200 && (inv.headers.get('content-type') || '').includes('pdf'));
  check('other users cannot get the invoice', (await get(`/api/orders/${order.data.order_id}/invoice`, { token: T })).status === 404);

  // ------------------------------------------------------ seller dashboard
  section('Seller dashboard data');
  const stats = await get('/api/orders/seller-stats', { token: R });
  check('stats have 6 months of revenue', stats.status === 200 && stats.data.monthly.length === 6);
  check('this month includes the new sale', stats.data.monthly[5].revenue >= 75 + 380);
  check('revenue split by category', stats.data.by_category.length >= 2);
  const sales = await get('/api/orders/sales', { token: R });
  check('sales list shows the buyer', sales.data.some((s) => s.order_id === order.data.order_id && s.buyer_name === 'Nusrat Jahan'));

  // --------------------------------------------------------------- chat
  section('Real-time chat (Socket.io)');
  const start = await post('/api/chat/start', { user_id: rafi.user.id, listing_id: newId }, { token: N });
  check('conversation opened', start.status === 200 && start.data.id);
  const sR = await socketClient(R);
  const sN = await socketClient(N);
  check('both users connect with their JWT', true);
  sN.emit('chat:typing', { conversationId: start.data.id });
  const typing = await sR.waitFor('chat:typing').catch(() => null);
  check('seller sees the typing indicator', typing && typing.conversationId === start.data.id);
  sN.emit('chat:send', { conversationId: start.data.id, body: 'Hi! Is a printed copy available too?' });
  const live = await sR.waitFor('chat:message').catch(() => null);
  check('seller receives the message live', live && live.body.includes('printed copy'));
  const rest = await post(`/api/chat/${start.data.id}/messages`, { body: 'Only the PDF for now.' }, { token: R });
  check('REST fallback sends a message', rest.status === 201);
  const reply = await sN.waitFor('chat:message').catch(() => null);
  check('buyer receives it live too', reply !== null);
  const hist = await get(`/api/chat/${start.data.id}/messages`, { token: N });
  check('history has both messages', hist.data.length >= 2);
  check('strangers cannot read the chat', (await get(`/api/chat/${start.data.id}/messages`, { token: T })).status === 404);
  const bad1 = await socketClient('bad-token').then(() => false).catch(() => true);
  check('socket refuses a bad token', bad1);
  sR.close();
  sN.close();

  // ----------------------------------------------------------- tutoring
  section('Tutoring: slots, booking, calendar, rating');
  const startAt = new Date(Date.now() + 9 * 86400000);
  startAt.setHours(20, 0, 0, 0);
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const endAt = new Date(startAt.getTime() + 3600000);
  const slot = await post('/api/tutoring/slots', { course_code: 'CSE 221', start_time: fmt(startAt), end_time: fmt(endAt), rate: 300, mode: 'online', location: 'Google Meet' }, { token: T });
  check('tutor publishes a slot', slot.status === 201, JSON.stringify(slot.data));
  check('overlapping slot refused', (await post('/api/tutoring/slots', { course_code: 'CSE 221', start_time: fmt(startAt), end_time: fmt(endAt), rate: 300, mode: 'online', location: 'Meet' }, { token: T })).status === 400);
  const ymd = fmt(startAt).slice(0, 10);
  const day = await get(`/api/tutoring/slots?from=${ymd}&to=${ymd}`);
  check('calendar day filter finds it', day.data.some((s) => s.id === slot.data.id));
  check('tutor cannot book own slot', (await post(`/api/tutoring/slots/${slot.data.id}/book`, {}, { token: T })).status === 400);
  const book = await post(`/api/tutoring/slots/${slot.data.id}/book`, { note: 'Joins and subqueries please' }, { token: N });
  check('student books the slot', book.status === 201);
  check('second booking refused', (await post(`/api/tutoring/slots/${slot.data.id}/book`, {}, { token: R })).status === 400);
  check('tutor confirms', (await put(`/api/tutoring/bookings/${book.data.id}`, { action: 'confirm' }, { token: T })).status === 200);
  check('cannot complete before the session starts', (await put(`/api/tutoring/bookings/${book.data.id}`, { action: 'complete' }, { token: T })).status === 400);
  const myBookings = await get('/api/tutoring/bookings', { token: N });
  const done = myBookings.data.find((b) => b.status === 'completed' && !b.tutor_rating);
  check('a completed session is waiting for a rating', !!done);
  const rated = await post(`/api/tutoring/bookings/${done.id}/rate`, { rating: 5, feedback: 'Explained everything clearly.' }, { token: N });
  check('student rates the tutor after the session', rated.status < 300, JSON.stringify(rated.data));
  const tr = await get(`/api/tutoring/tutors/${done.tutor_id}/reviews`);
  check('rating shows on the tutor profile', tr.data.some((r) => r.comment === 'Explained everything clearly.'));
  check('student cancels the upcoming booking', (await put(`/api/tutoring/bookings/${book.data.id}`, { action: 'cancel' }, { token: N })).status === 200);

  // ---------------------------------------------------------- recommendations
  section('Course-based recommendations');
  const forN = await get('/api/recommendations', { token: N });
  check('personal picks returned for a logged-in buyer', forN.status === 200 && forN.data.items.length > 0, JSON.stringify(forN.data).slice(0, 200));
  check('none of them are already bought', !forN.data.items.some((l) => l.id === newId));

  // ------------------------------------------------- reports and disputes
  section('Reports, disputes and admin');
  const listingReport = await post('/api/reports', { target_type: 'listing', target_id: 7, reason: 'copyright', details: 'This looks copied from the official textbook slides.' }, { token: N });
  check('buyer reports a listing', listingReport.status === 201);
  const meetupOrder = await post('/api/orders', { items: [{ listing_id: 11, qty: 1 }], payment_method: 'cash' }, { token: N });
  const disputedItem = (await get('/api/orders/mine', { token: N })).data.find((x) => x.id === meetupOrder.data?.order_id)?.items[0];
  if (!disputedItem) check('order for the dispute test placed', false, JSON.stringify(meetupOrder.data));
  else {
    const dispute = await post('/api/reports', { target_type: 'order_item', target_id: disputedItem.id, reason: 'not_delivered', details: 'Seller did not come to the meetup twice.' }, { token: N });
    check('buyer opens an order dispute', dispute.status === 201);
    check('order marked disputed', (await get('/api/orders/mine', { token: N })).data.find((x) => x.id === meetupOrder.data.order_id).status === 'disputed');
    const tNotes = await get('/api/notifications', { token: T });
    check('seller notified about the dispute', tNotes.data.items.some((n) => n.type === 'dispute'));
    const refund = await put(`/api/admin/reports/${dispute.data.id}`, { status: 'resolved', response: 'Seller missed two meetups, buyer refunded.', action: 'refund' }, { token: admin });
    check('admin resolves with a mock refund', refund.status === 200);
    const back = (await get('/api/orders/mine', { token: N })).data.find((x) => x.id === meetupOrder.data.order_id);
    check('item cancelled and order closed', back.items[0].status === 'cancelled' && back.status !== 'disputed');
    check('stock restored', (await get('/api/listings/11')).data.stock === 1);
  }
  const hide = await put(`/api/admin/reports/${listingReport.data.id}`, { status: 'resolved', response: 'Copied slides are not allowed.', action: 'hide_listing' }, { token: admin });
  check('admin hides the reported listing', hide.status === 200 && (await get('/api/listings/7')).status === 404);
  const myReports = await get('/api/reports/mine', { token: N });
  check('reporter sees the admin response', myReports.data.some((r) => r.admin_response === 'Copied slides are not allowed.'));

  const ver = await get('/api/admin/verifications', { token: admin });
  const newUser = ver.data.find((u) => u.email === `test${stamp}@edumarket.test`);
  check('new student ID waits for verification', !!newUser);
  const img = await call('GET', `/api/admin/users/${newUser.id}/id-card`, { token: admin, raw: true });
  check('admin can view the private ID image', img.status === 200);
  check('ID images are not public', (await get(`/storage/ids/x.png`)).status === 404);
  check('admin verifies the ID', (await put(`/api/admin/users/${newUser.id}/verify`, { decision: 'verified' }, { token: admin })).status === 200);
  check('admin suspends a user', (await put(`/api/admin/users/${newUser.id}/status`, { status: 'suspended' }, { token: admin })).status === 200);
  check('suspended user is locked out', (await get('/api/auth/me', { token: reg.data.token })).status === 403);
  check('admin reactivates the user', (await put(`/api/admin/users/${newUser.id}/status`, { status: 'active' }, { token: admin })).status === 200);
  const adminStats = await get('/api/admin/stats', { token: admin });
  check('admin stats load', adminStats.status === 200 && adminStats.data.users.total >= 7);
  const course = await post('/api/admin/courses', { code: `CSE ${stamp.slice(-3)}9`, title: 'E2E Test Course', department: 'CSE' }, { token: admin });
  check('admin adds a course', course.status === 201);

  console.log(`\n${passed} passed, ${failed} failed`);
  console.log('Tip: run `npm run db:setup` to reset the demo data.');
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
