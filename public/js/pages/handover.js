// Seller side of the QR handover. Three ways in:
//  1. "Scan buyer's QR" in the dashboard opens this page with ?i=<item>, and
//     the camera scans the buyer's QR right here.
//  2. The seller scans the QR with the phone's own camera app. The QR is a link
//     to this page with ?i=<item>&c=<code>, so it opens with the code filled in.
//  3. No camera: type the 8-character code shown under the QR.
import { api, renderLayout, requireLogin, qs, h, icon, ICONS, fmtDateTime } from '../core.js';

requireLogin();
renderLayout('');

const $ = (id) => document.getElementById(id);
const root = $('ho-root');
const itemId = Number(qs('i'));
const codeFromLink = (qs('c') || '').toUpperCase();
let stream = null;
let scanning = false;
let resumeScan = null; // restarts the scan loop after a rejected code

const box = (inner) => `<div class="panel p-6">${inner}</div>`;
const back = '<a class="btn" href="/dashboard.html#sales">Back to sales</a>';

let info;
try {
  info = await api(`/orders/items/${itemId}/handover-info`);
} catch (err) {
  $('ho-title').textContent = 'Handover not found';
  root.innerHTML = box(`<p class="text-sm">${h(err.message)}</p><div class="mt-4">${back}</div>`);
  throw err;
}
$('ho-title').textContent = info.title;
$('ho-sub').textContent = `${info.qty > 1 ? `${info.qty} × · ` : ''}Buyer: ${info.buyer_name}${info.meetup_location ? ` · ${info.meetup_location}, ${fmtDateTime(info.meetup_time)}` : ''}`;

if (info.status === 'meetup_confirmed') done(false);
else if (info.status !== 'awaiting_meetup') root.innerHTML = box(`<p class="text-sm">This item is ${h(info.status.replace('_', ' '))}, so there is nothing to hand over.</p><div class="mt-4">${back}</div>`);
else if (info.role === 'buyer') {
  root.innerHTML = box(`<p class="text-sm">This is your own handover code. Show the QR from <b>Dashboard → My orders → Show handover QR</b> to the seller, and they scan it.</p>
    <div class="mt-4"><a class="btn btn-primary" href="/dashboard.html#orders">Go to my orders</a></div>`);
} else if (codeFromLink) {
  confirmScreen(codeFromLink);
} else {
  scanner();
}

// ------------------------------------------------------------ opened from a scanned link
function confirmScreen(code) {
  root.innerHTML = box(`
    <p class="text-sm">You scanned <b>${h(info.buyer_name)}</b>'s handover code. Confirm once you have given them the item.</p>
    <button id="ho-confirm" class="btn btn-primary btn-lg w-full mt-5">${icon(ICONS.check, 'w-5 h-5')} I handed it over</button>
    <p id="ho-error" class="hidden text-sm text-red-600 mt-3" role="alert"></p>`);
  $('ho-confirm').onclick = () => submit(code, 'qr_scan');
}

// ------------------------------------------------------------ in-page scanner
async function scanner() {
  root.innerHTML = box(`
    <div class="relative aspect-square bg-gray-900 rounded-xl overflow-hidden">
      <video id="ho-video" class="w-full h-full object-cover" autoplay playsinline muted></video>
      <div class="absolute inset-[18%] border-2 border-white/80 rounded-xl pointer-events-none"></div>
      <p id="ho-cam-msg" class="absolute inset-x-0 bottom-3 text-center text-xs text-white/90">Starting the camera…</p>
    </div>
    <p class="text-sm text-muted mt-3">Ask ${h(info.buyer_name)} to open <b>Show handover QR</b> and point your camera at it.</p>
    <form id="ho-form" class="mt-5 flex gap-2">
      <label for="ho-code" class="sr-only">Handover code</label>
      <input id="ho-code" class="input font-mono uppercase tracking-widest" placeholder="Or type the code, e.g. ABCD-EFGH" maxlength="9" autocomplete="off" required>
      <button class="btn btn-primary">Confirm</button>
    </form>
    <p id="ho-error" class="hidden text-sm text-red-600 mt-3" role="alert"></p>`);
  $('ho-form').onsubmit = (e) => {
    e.preventDefault();
    submit($('ho-code').value.replace(/[^a-z0-9]/gi, ''), 'code');
  };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  } catch {
    $('ho-cam-msg').textContent = 'No camera access. Type the code below instead.';
    return;
  }
  $('ho-video').srcObject = stream;
  $('ho-cam-msg').textContent = 'Looking for a QR code…';
  const decode = await makeDecoder();
  scanning = true;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const loop = async () => {
    if (!scanning) return;
    const video = $('ho-video');
    if (video?.readyState >= 2) {
      const text = await decode(video, canvas, ctx).catch(() => null);
      const code = text && codeFrom(text);
      if (code) { scanning = false; submit(code, 'qr_scan'); return; }
      if (text) $('ho-cam-msg').textContent = 'That QR is not a handover code for this item.';
    }
    setTimeout(loop, 250);
  };
  resumeScan = () => { scanning = true; loop(); };
  loop();
}

// The browser's built-in BarcodeDetector where it exists (Chrome on Android,
// Safari), otherwise the jsQR library on frames drawn into a canvas.
async function makeDecoder() {
  if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    return async (video) => (await detector.detect(video))[0]?.rawValue || null;
  }
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/vendor/jsqr/jsQR.js';
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
  return async (video, canvas, ctx) => {
    const w = 480;
    const hgt = Math.round((video.videoHeight / video.videoWidth) * w) || w;
    canvas.width = w;
    canvas.height = hgt;
    ctx.drawImage(video, 0, 0, w, hgt);
    return window.jsQR(ctx.getImageData(0, 0, w, hgt).data, w, hgt, { inversionAttempts: 'dontInvert' })?.data || null;
  };
}

// Accept only a handover link for this item and pull out its code.
function codeFrom(text) {
  try {
    const u = new URL(text);
    if (u.pathname !== '/handover.html' || Number(u.searchParams.get('i')) !== itemId) return null;
    return (u.searchParams.get('c') || '').toUpperCase() || null;
  } catch { return null; }
}

// ------------------------------------------------------------ confirm
async function submit(code, via) {
  try {
    await api(`/orders/items/${itemId}/handover`, { method: 'POST', body: { code, via } });
    done(true);
  } catch (err) {
    const el = $('ho-error');
    if (el) { el.textContent = err.message; el.classList.remove('hidden'); }
    if (via === 'qr_scan' && resumeScan) setTimeout(resumeScan, 1500);
  }
}

function done(justNow) {
  scanning = false;
  stream?.getTracks().forEach((t) => t.stop());
  history.replaceState(null, '', `/handover.html?i=${itemId}`); // keep the code out of the address bar
  root.innerHTML = box(`<div class="text-center py-4">
    <span class="mx-auto w-16 h-16 rounded-full bg-green-100 text-green-700 grid place-items-center">${icon(ICONS.check, 'w-8 h-8')}</span>
    <p class="mt-4 font-semibold">${justNow ? 'Handover confirmed. Sale complete.' : 'This handover is already complete.'}</p>
    <p class="text-sm text-muted mt-1">${justNow ? `${h(info.buyer_name)} has been told.` : ''}</p>
    <div class="mt-5">${back}</div>
  </div>`);
}
