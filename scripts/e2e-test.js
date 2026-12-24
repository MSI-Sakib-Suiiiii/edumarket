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
    const acks = new Map();
    let ackId = 0;
    const timer = setTimeout(() => reject(new Error('socket timeout')), 5000);
    ws.onmessage = ({ data }) => {
      if (data.startsWith('0')) ws.send(`40${JSON.stringify({ token })}`);
      else if (data === '2') ws.send('3');
      else if (data.startsWith('40')) {
        clearTimeout(timer);
        resolve({
          events,
          emit: (name, payload) => ws.send(`42${JSON.stringify([name, payload])}`),
          request: (name, payload) => new Promise((res) => { const i = ackId++; acks.set(i, res); ws.send(`42${i}${JSON.stringify([name, payload])}`); }),
          waitFor: (name, ms = 3000) => new Promise((res, rej) => {
            const found = events.find((e) => e[0] === name);
            if (found) return res(found[1]);
            const t = setTimeout(() => rej(new Error(`no ${name} event`)), ms);
            waiters.push({ name, res: (v) => { clearTimeout(t); res(v); } });
          }),
          close: () => ws.close(),
        });
      } else if (data.startsWith('44')) { clearTimeout(timer); reject(new Error(`socket refused: ${data}`)); }
      else if (data.startsWith('43')) {
        const m = data.slice(2).match(/^(\d+)(.*)$/);
        const [payload] = JSON.parse(m[2]);
        acks.get(Number(m[1]))?.(payload);
        acks.delete(Number(m[1]));
      } else if (data.startsWith('42')) {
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
  check('every demo listing has a picture', all.data.every((l) => /^seed\/images\/[\w-]+\.jpg$/.test(l.image_path || '')));
  const pic = await call('GET', `/media/${detail.data.image_path}`, { raw: true });
  const picBytes = Buffer.from(await pic.arrayBuffer());
  check('demo picture is served as a JPEG', pic.status === 200 && pic.headers.get('content-type') === 'image/jpeg' && picBytes[0] === 0xff && picBytes[1] === 0xd8);
  const sneaky = await get('/media/seed/images/..%2F..%2F..%2F.env');
  check('seed picture route rejects odd names', sneaky.status === 404);
  const preview = await call('GET', '/api/listings/1/preview', { raw: true });
  const previewPdf = await PDFDocument.load(Buffer.from(await preview.arrayBuffer()));
  check('watermarked preview is a 2-page PDF', preview.status === 200 && previewPdf.getPageCount() === 2);
  const blocked = await get('/api/listings/1/download');
  check('full PDF needs login', blocked.status === 401);
  const recs = await get('/api/listings/1/recommendations');
  check('listing recommendations returned', recs.status === 200 && Array.isArray(recs.data.same_course));
  section('Pages');
  const everyListing = await get('/api/listings?limit=100');
  const p1 = await get('/api/listings?page=1&per_page=5');
  const p2 = await get('/api/listings?page=2&per_page=5');
  check('page 1 has 5 listings and the true total', p1.status === 200 && p1.data.items.length === 5 && p1.data.total === everyListing.data.length && p1.data.pages === Math.ceil(everyListing.data.length / 5));
  check('page 2 has different listings', p2.data.page === 2 && p2.data.items.every((l) => !p1.data.items.some((x) => x.id === l.id)));
  const pAll = [];
  for (let n = 1; n <= p1.data.pages; n++) pAll.push(...(await get(`/api/listings?page=${n}&per_page=5`)).data.items);
  check('all pages together list every listing once', pAll.length === everyListing.data.length && new Set(pAll.map((l) => l.id)).size === everyListing.data.length);
  const past = await get('/api/listings?page=999&per_page=5');
  check('a page past the end shows the last page', past.data.page === p1.data.pages && past.data.items.length > 0);
  const filtered = await get('/api/listings?page=1&category=notes');
  check('filters apply to the total', filtered.data.total === everyListing.data.filter((l) => l.category === 'notes').length);
  const st = await get('/api/stats');
  check('category counts add up to all live listings', Object.values(st.data.by_category).reduce((a, b) => a + b, 0) === st.data.listings);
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
  const noIdForm = new FormData();
  for (const [k, v] of form.entries()) {
    if (k === 'id_card') continue;
    noIdForm.append(k, k === 'email' ? `noid${stamp}@edumarket.test` : k === 'student_id' ? `2027${stamp}` : v);
  }
  check('register without an ID card is refused', (await call('POST', '/api/auth/register', { form: noIdForm })).status === 400);
  const P = reg.data.token; // ID pending, not verified yet
  check('unverified student cannot check out', (await post('/api/orders', { items: [{ listing_id: 13 }], payment_method: 'cash' }, { token: P })).status === 403);
  check('unverified student cannot list items', (await call('POST', '/api/listings', { token: P, form: new FormData() })).status === 403);
  check('unverified student cannot use the wishlist', (await post('/api/wishlist/13', {}, { token: P })).status === 403);
  check('unverified student cannot start a chat', (await post('/api/chat/start', { user_id: 2 }, { token: P })).status === 403);
  check('unverified student cannot book tutoring', (await post('/api/tutoring/slots/1/book', { note: 'hi' }, { token: P })).status === 403);
  check('unverified student can still browse', (await get('/api/listings', { token: P })).status === 200);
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
  check('admin sees it in the queue', queue.data.items.some((l) => l.id === newId) && queue.data.total >= 1);
  check('students cannot use admin API', (await get('/api/admin/stats', { token: N })).status === 403);
  check('approval is refused before the file is checked', (await put(`/api/admin/listings/${newId}`, { action: 'approve' }, { token: admin })).status === 400);
  check('admin cannot use the plain download link', (await get(`/api/listings/${newId}/download`, { token: admin })).status === 403);
  const review = await call('GET', `/api/admin/listings/${newId}/file`, { token: admin, raw: true });
  check('admin opens the PDF inline for review', review.status === 200 && (review.headers.get('content-disposition') || '').startsWith('inline'));
  check('students cannot open the review file', (await get(`/api/admin/listings/${newId}/file`, { token: N })).status === 403);
  const reviewNote = await get('/api/notifications', { token: R });
  check('seller notified that the file is being checked', reviewNote.data.items.some((n) => n.type === 'review' && n.message.includes('E2E Test DBMS')));
  const fileLog = await get(`/api/admin/listings/${newId}/file-log`, { token: admin });
  check('file view is logged', fileLog.status === 200 && fileLog.data.length === 1);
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

  section('QR code meetup handover');
  // Seed item 11: Nusrat bought a multimeter from Rafi, and the meetup is already set.
  check('seller cannot fetch the buyer\'s handover QR', (await get('/api/orders/items/11/handover', { token: R })).status === 403);
  const qr = await get('/api/orders/items/11/handover', { token: N });
  check('buyer gets a QR (SVG) and an 8-character code', qr.status === 200 && /^<svg/.test(qr.data.svg) && /^[A-Z2-9]{8}$/.test(qr.data.code));
  check('the QR is a link to the scan page for this item', qr.data.url.endsWith(`/handover.html?i=11&c=${qr.data.code}`));
  check('asking again gives the same code', (await get('/api/orders/items/11/handover', { token: N })).data.code === qr.data.code);
  check('the code never appears in the seller\'s sales list', (await get('/api/orders/sales', { token: R })).data.every((x) => !('handover_code' in x)));
  check('the code is not in the buyer\'s order list either', (await get('/api/orders/mine', { token: N })).data.flatMap((o) => o.items).every((x) => !('handover_code' in x)));
  check('a wrong code is refused', (await post('/api/orders/items/11/handover', { code: 'AAAAAAAA' }, { token: R })).status === 400);
  check('the buyer cannot confirm with their own code', (await post('/api/orders/items/11/handover', { code: qr.data.code }, { token: N })).status === 403);
  check('seller scans the right code', (await post('/api/orders/items/11/handover', { code: qr.data.code.toLowerCase(), via: 'qr_scan' }, { token: R })).status === 200);
  const handed = (await get('/api/orders/sales', { token: R })).data.find((x) => x.id === 11);
  check('the sale is complete and recorded as a QR scan', handed.status === 'meetup_confirmed' && handed.handover_method === 'qr_scan');
  check('the same code cannot be used twice', (await post('/api/orders/items/11/handover', { code: qr.data.code }, { token: R })).status === 400);
  check('buyer is told the handover happened', (await get('/api/notifications', { token: N })).data.items.some((x) => x.message.startsWith('Handover confirmed')));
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
  check('a student cannot open a chat with the admin', (await post('/api/chat/start', { user_id: 1 }, { token: N })).status === 403);
  const pId = reg.data.user.id;
  check('unverified students cannot be messaged by students', (await post('/api/chat/start', { user_id: pId }, { token: N })).status === 403);
  const adminDm = await post('/api/chat/start', { user_id: pId }, { token: admin });
  check('admin opens a direct chat with an unverified student', adminDm.status === 200 && adminDm.data.id);
  await post(`/api/chat/${adminDm.data.id}/messages`, { body: 'Please upload a clearer photo of your ID card.' }, { token: admin });
  const pList = await get('/api/chat', { token: P });
  check('unverified student sees the admin chat with an unread count', pList.data.length === 1 && pList.data[0].other_role === 'admin' && pList.data[0].unread === 1);
  check('unverified student can reply to the admin', (await post(`/api/chat/${adminDm.data.id}/messages`, { body: 'Uploaded a new one.' }, { token: P })).status === 201);
  check('unverified student still cannot reach other students', (await post('/api/chat/start', { user_id: rafi.user.id }, { token: P })).status === 403);

  section('Group chats');
  const grp = await post('/api/chat/groups', { title: 'Meetup help', user_ids: [rafi.user.id, nusrat.user.id] }, { token: admin });
  check('admin creates a group chat', grp.status === 201 && grp.data.id);
  check('students cannot create groups', (await post('/api/chat/groups', { title: 'x', user_ids: [2] }, { token: N })).status === 403);
  sR.events.length = 0; // ignore earlier chats' events
  sN.emit('chat:send', { conversationId: grp.data.id, body: 'Hello everyone' });
  const gLive = await sR.waitFor('chat:message').catch(() => null);
  check('group members receive messages live', gLive && gLive.conversation_id === grp.data.id && gLive.sender_name);
  const addT = await post(`/api/chat/${grp.data.id}/members`, { user_id: tanvir.user.id }, { token: admin });
  check('admin adds a person', addT.status === 200 || addT.status === 201);
  const gDetail = await get(`/api/chat/${grp.data.id}`, { token: T });
  check('the added person sees 4 members', gDetail.status === 200 && gDetail.data.members.length === 4);
  const gMsgs = await get(`/api/chat/${grp.data.id}/messages`, { token: T });
  check('a system note records who was added', gMsgs.data.some((m) => m.kind === 'system' && m.body.includes('added')));
  check('students cannot add people', (await post(`/api/chat/${grp.data.id}/members`, { user_id: 4 }, { token: N })).status === 403);
  check('admin removes a person', (await call('DELETE', `/api/chat/${grp.data.id}/members/${tanvir.user.id}`, { token: admin })).status === 200);
  check('a removed person loses access', (await get(`/api/chat/${grp.data.id}/messages`, { token: T })).status === 404);
  check('admin closes the chat', (await put(`/api/chat/${grp.data.id}/close`, { closed: true }, { token: admin })).status === 200);
  check('a closed chat refuses new messages', (await post(`/api/chat/${grp.data.id}/messages`, { body: 'hi' }, { token: N })).status === 400);
  check('admin can reopen it', (await put(`/api/chat/${grp.data.id}/close`, { closed: false }, { token: admin })).status === 200
    && (await post(`/api/chat/${grp.data.id}/messages`, { body: 'back' }, { token: N })).status === 201);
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

  // ------------------------------------------------------- video tutoring
  section('Video tutoring (WebRTC signalling)');
  // Campus time, as the server compares slot times with NOW() in DB_TIME_ZONE (+06:00 by default).
  const tz = (process.env.DB_TIME_ZONE || '+06:00').match(/^([+-])(\d\d):(\d\d)$/);
  const tzMs = (tz[1] === '-' ? -1 : 1) * (Number(tz[2]) * 60 + Number(tz[3])) * 60000;
  const campus = (ms) => new Date(Date.now() + tzMs + ms).toISOString().slice(0, 16);
  const vslot = await post('/api/tutoring/slots', { course_code: 'CSE 221', start_time: campus(5 * 60000), end_time: campus(65 * 60000), rate: 300, mode: 'online', location: '' }, { token: R });
  check('tutor publishes an online slot without a meeting link', vslot.status === 201, JSON.stringify(vslot.data));
  const vbook = await post(`/api/tutoring/slots/${vslot.data.id}/book`, { note: 'Normal forms' }, { token: N });
  const vid = vbook.data?.id;
  check('online slot gets the built-in video room as its place', (await get('/api/tutoring/bookings', { token: N })).data.find((b) => b.id === vid)?.location === 'EduMarket video call');
  check('room stays closed until the tutor confirms', (await get(`/api/calls/${vid}`, { token: N })).data.can_join === false);
  await put(`/api/tutoring/bookings/${vid}`, { action: 'confirm' }, { token: R });
  const vcall = await get(`/api/calls/${vid}`, { token: N });
  check('room opens 15 minutes before the start for the student', vcall.data.can_join === true && vcall.data.peer.name.startsWith('Rafi') && vcall.data.ice_servers.length > 0);
  check('tutor sees the student as the other person', (await get(`/api/calls/${vid}`, { token: R })).data.role === 'tutor');
  check('other students cannot see the room', (await get(`/api/calls/${vid}`, { token: T })).status === 404);
  check('in-person sessions have no video room', (await get('/api/calls/1', { token: N })).data.can_join === false);
  const cT = await socketClient(R); // the tutor
  const cN = await socketClient(N);
  const cR = await socketClient(T); // a stranger
  const j1 = await cT.request('call:join', { bookingId: vid });
  check('tutor joins first and waits', j1.ok && j1.peerPresent === false);
  const j2 = await cN.request('call:join', { bookingId: vid });
  check('student joins and finds the tutor there', j2.ok && j2.peerPresent === true);
  check('tutor is told the student joined', !!(await cT.waitFor('call:peer-joined').catch(() => null)));
  check('a stranger cannot join the room', (await cR.request('call:join', { bookingId: vid })).ok === false);
  cT.emit('call:signal', { bookingId: vid, description: { type: 'offer', sdp: 'test-offer' } });
  const relayed = await cN.waitFor('call:signal').catch(() => null);
  check('the offer is relayed to the student', relayed?.description?.sdp === 'test-offer');
  cR.emit('call:signal', { bookingId: vid, candidate: { candidate: 'evil' } });
  cN.events.length = 0;
  await new Promise((r) => setTimeout(r, 400));
  check('signals from outside the room are dropped', !cN.events.some((e) => e[0] === 'call:signal'));
  cN.emit('call:leave');
  check('tutor is told when the student leaves', await cT.waitFor('call:peer-left').then(() => true, () => false));
  cT.close(); cN.close(); cR.close();

  // ------------------------------------------------ installable app and push
  section('Installable app (PWA) and web push');
  const manifest = await call('GET', '/manifest.webmanifest', { raw: true });
  const mf = await manifest.json();
  check('manifest is served with icons and standalone display', manifest.ok && mf.display === 'standalone' && mf.icons.some((i) => i.sizes === '512x512'));
  const sw = await call('GET', '/sw.js', { raw: true });
  check('service worker script is served', sw.ok && (await sw.text()).includes("addEventListener('push'"));
  check('offline fallback page is served', (await get('/offline.html')).status === 200);
  const vapid = await get('/api/push/key');
  check('server has a VAPID public key (generated and saved once)', vapid.status === 200 && /^[A-Za-z0-9_-]{80,}$/.test(vapid.data.key));
  check('the key stays the same', (await get('/api/push/key')).data.key === vapid.data.key);
  const fakeSub = { endpoint: `https://push.example.invalid/${stamp}`, keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } };
  check('subscribing needs a login', (await post('/api/push/subscribe', fakeSub)).status === 401);
  check('a logged-in user subscribes this browser', (await post('/api/push/subscribe', fakeSub, { token: N })).status === 201);
  check('non-https endpoints are refused', (await post('/api/push/subscribe', { ...fakeSub, endpoint: 'http://evil.test/x' }, { token: N })).status === 400);
  check('unsubscribe works', (await post('/api/push/unsubscribe', { endpoint: fakeSub.endpoint }, { token: N })).status === 200);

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
    const dchat = await post(`/api/chat/report/${dispute.data.id}`, {}, { token: admin });
    check('admin opens a dispute group chat from the report', dchat.status === 201 || dchat.status === 200);
    const dd = await get(`/api/chat/${dchat.data.id}`, { token: T });
    check('buyer, seller and admin are all in it', dd.status === 200 && dd.data.members.length === 3 && dd.data.title.startsWith('Dispute'));
    check('opening it again reuses the same chat', (await post(`/api/chat/report/${dispute.data.id}`, {}, { token: admin })).data.id === dchat.data.id);
    check('report shows its chat', (await get('/api/admin/reports', { token: admin })).data.find((r) => r.id === dispute.data.id)?.chat_id === dchat.data.id);
    check('seller can answer in the dispute chat', (await post(`/api/chat/${dchat.data.id}/messages`, { body: 'I was sick both days, sorry.' }, { token: T })).status === 201);
    const refund = await put(`/api/admin/reports/${dispute.data.id}`, { status: 'resolved', response: 'Seller missed two meetups, buyer refunded.', action: 'refund' }, { token: admin });
    check('admin resolves with a mock refund', refund.status === 200);
    const back = (await get('/api/orders/mine', { token: N })).data.find((x) => x.id === meetupOrder.data.order_id);
    check('item cancelled and order closed', back.items[0].status === 'cancelled' && back.status !== 'disputed');
    check('stock restored', (await get('/api/listings/11')).data.stock === 1);
    const after = await get(`/api/chat/${dchat.data.id}`, { token: N });
    check('resolving the report closes its chat', !!after.data.closed_at);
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
  check('verified student is unlocked', (await post('/api/wishlist/13', {}, { token: P })).status < 300);

  section('Become a seller');
  check('a buyer cannot list items', (await call('POST', '/api/listings', { token: P, form: new FormData() })).status === 403);
  check('a buyer cannot post tutoring slots', (await post('/api/tutoring/slots', { course_code: 'CSE 221' }, { token: N })).status === 403);
  const terms = await get('/api/seller/terms');
  check('seller agreement terms are public', terms.status === 200 && terms.data.terms.length >= 5 && !!terms.data.review_consent);
  const apply = { signature_name: 'Test Student', phone: '01711000000', sells: ['notes', 'tutoring'], about: 'My notes', agree: true, review_consent: true };
  check('file review consent is required', (await post('/api/seller/apply', { ...apply, review_consent: false }, { token: P })).status === 400);
  check('agreement must be accepted', (await post('/api/seller/apply', { ...apply, agree: false }, { token: P })).status === 400);
  check('signature must match the account name', (await post('/api/seller/apply', { ...apply, signature_name: 'Someone Else' }, { token: P })).status === 400);
  check('signed agreement is sent', (await post('/api/seller/apply', apply, { token: P })).status === 201);
  check('cannot apply twice while pending', (await post('/api/seller/apply', apply, { token: P })).status === 400);
  check('still cannot list while pending', (await call('POST', '/api/listings', { token: P, form: new FormData() })).status === 403);
  const sreqs = await get('/api/admin/seller-requests?status=pending', { token: admin });
  const sreq = sreqs.data.requests.find((r) => r.email === `test${stamp}@edumarket.test`);
  check('admin sees the signed agreement', !!sreq && sreq.signature_name === 'Test Student' && sreq.sells === 'notes,tutoring');
  check('students cannot review seller requests', (await get('/api/admin/seller-requests', { token: N })).status === 403);
  check('admin approves the seller', (await put(`/api/admin/seller-requests/${sreq.id}`, { decision: 'approved' }, { token: admin })).status === 200);
  const myApp = await get('/api/seller/application', { token: P });
  check('student sees seller approval', myApp.data.seller_status === 'approved');
  check('approved seller can reach listing creation', (await call('POST', '/api/listings', { token: P, form: new FormData() })).status === 400);
  check('admin can revoke selling rights', (await put(`/api/admin/seller-requests/${sreq.id}`, { decision: 'revoked', note: 'Test revoke' }, { token: admin })).status === 200);
  check('revoked seller cannot list', (await call('POST', '/api/listings', { token: P, form: new FormData() })).status === 403);
  check('admin suspends a user', (await put(`/api/admin/users/${newUser.id}/status`, { status: 'suspended' }, { token: admin })).status === 200);
  check('suspended user is locked out', (await get('/api/auth/me', { token: reg.data.token })).status === 403);
  check('admin reactivates the user', (await put(`/api/admin/users/${newUser.id}/status`, { status: 'active' }, { token: admin })).status === 200);
  const up = await get('/api/admin/users?page=1&per_page=3', { token: admin });
  check('admin users list is paged', up.status === 200 && up.data.items.length === 3 && up.data.total >= 7 && up.data.pages >= 3);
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
