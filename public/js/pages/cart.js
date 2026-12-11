import { api, renderLayout, getUser, cart, toast, h, money, CATEGORY, icon, ICONS, downloadFile } from '../core.js';

renderLayout('cart');
const root = document.getElementById('cart-root');

function render() {
  const items = cart.items();
  if (!items.length) {
    root.innerHTML = `
      <div class="empty py-16">
        <div class="font-display text-3xl font-bold text-ink">Your cart is empty.</div>
        <p class="mt-2">Find notes, books and kits by course code.</p>
        <a href="/catalog.html" class="btn btn-primary mt-6">Browse the board</a>
      </div>`;
    return;
  }
  const digital = items.filter((i) => i.category === 'notes');
  const meetup = items.filter((i) => i.category !== 'notes');
  const user = getUser();

  root.innerHTML = `
    <div class="grid lg:grid-cols-[1fr_380px] gap-8 items-start">
      <div class="panel divide-y-2 divide-ink/10">
        ${items.map((i) => `
          <div class="p-5 flex gap-4 items-center">
            <span class="w-14 h-14 shrink-0 rounded-lg border-2 border-ink grid place-items-center ${CATEGORY[i.category].bg}">${icon(CATEGORY[i.category].icon, 'w-7 h-7')}</span>
            <div class="flex-1 min-w-0">
              <a href="/listing.html?id=${i.id}" class="font-semibold hover:underline line-clamp-1">${h(i.title)}</a>
              <div class="font-mono text-xs text-muted mt-1">${h(i.course_code)} · ${h(i.seller_name)} · ${i.category === 'notes' ? 'Instant PDF' : 'Campus meetup'}</div>
            </div>
            ${i.category !== 'notes' && i.stock > 1 ? `<input type="number" min="1" max="${i.stock}" value="${i.qty}" data-qty="${i.id}" class="input w-16 py-1.5 text-center" aria-label="Quantity">` : '<span class="font-mono text-xs w-16 text-center">×1</span>'}
            <span class="font-mono font-semibold w-20 text-right">${money(i.price * i.qty)}</span>
            <button class="icon-btn w-8 h-8" data-remove="${i.id}" aria-label="Remove">${icon(ICONS.x, 'w-4 h-4')}</button>
          </div>`).join('')}
      </div>

      <aside class="panel p-6 lg:sticky lg:top-24">
        <h2 class="text-2xl font-bold">Order summary</h2>
        <dl class="mt-4 space-y-2 text-sm">
          ${digital.length ? `<div class="flex justify-between"><dt>Digital notes (${digital.length})</dt><dd class="font-mono">${money(digital.reduce((s, i) => s + i.price, 0))}</dd></div>` : ''}
          ${meetup.length ? `<div class="flex justify-between"><dt>Meetup items (${meetup.reduce((s, i) => s + i.qty, 0)})</dt><dd class="font-mono">${money(meetup.reduce((s, i) => s + i.price * i.qty, 0))}</dd></div>` : ''}
          <div class="flex justify-between"><dt>Platform fee</dt><dd class="font-mono">৳0</dd></div>
          <div class="flex justify-between border-t-2 border-ink pt-3 text-lg font-bold"><dt>Total</dt><dd class="font-mono">${money(cart.total())}</dd></div>
        </dl>
        ${user && user.role === 'student' ? `
        <form id="checkout-form" class="mt-6 space-y-4">
          <fieldset>
            <legend class="label">Pay with (demo)</legend>
            <div class="grid grid-cols-2 gap-2 text-sm font-semibold">
              ${[['bkash', 'bKash'], ['nagad', 'Nagad'], ['card', 'Card'], ['cash', 'Cash at meetup']].map(([v, t], n) => `
                <label class="flex items-center gap-2 border-2 border-ink rounded-lg px-3 py-2 cursor-pointer has-[:checked]:bg-highlight has-[:checked]:shadow-hard-sm ${v === 'cash' && !meetup.length ? 'hidden' : ''}">
                  <input type="radio" name="payment_method" value="${v}" ${n === 0 ? 'checked' : ''} class="accent-chalk"> ${t}</label>`).join('')}
            </div>
          </fieldset>
          <div id="pay-fields"></div>
          <p class="text-xs text-muted bg-highlight/30 border-2 border-dashed border-ink rounded-lg p-2.5">This is a mock checkout for a class project. No money is charged and no payment details are saved.</p>
          <button class="btn btn-primary btn-lg w-full" id="place-btn">Place order · ${money(cart.total())}</button>
        </form>` : user ? '<p class="mt-6 text-sm">Admin accounts cannot place orders.</p>' : `
        <a href="/login.html?next=/cart.html" class="btn btn-primary btn-lg w-full mt-6">Log in to check out</a>
        <p class="text-xs text-muted mt-2 text-center">Your cart is saved on this device.</p>`}
      </aside>
    </div>`;

  root.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => { cart.remove(Number(b.dataset.remove)); render(); }));
  root.querySelectorAll('[data-qty]').forEach((inp) => inp.addEventListener('change', () => { cart.setQty(Number(inp.dataset.qty), Number(inp.value)); render(); }));

  const form = document.getElementById('checkout-form');
  if (!form) return;
  const payFields = document.getElementById('pay-fields');
  const paint = () => {
    const m = form.payment_method.value;
    payFields.innerHTML = m === 'bkash' || m === 'nagad'
      ? `<label class="label" for="payer_phone">${m === 'bkash' ? 'bKash' : 'Nagad'} number</label><input id="payer_phone" name="payer_phone" class="input" placeholder="01XXXXXXXXX" required pattern="01[0-9]{9}" inputmode="numeric">`
      : m === 'card'
        ? '<label class="label" for="card_number">Card number (any 16 digits)</label><input id="card_number" name="card_number" class="input font-mono" placeholder="4242 4242 4242 4242" required inputmode="numeric" autocomplete="off">'
        : '<p class="text-sm">You pay the seller in cash when you meet. Digital notes in this order unlock right away.</p>';
  };
  form.addEventListener('change', paint);
  paint();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('place-btn');
    btn.disabled = true;
    btn.textContent = 'Processing payment…';
    try {
      const body = {
        items: cart.items().map((i) => ({ listing_id: i.id, qty: i.qty })),
        payment_method: form.payment_method.value,
        payer_phone: form.payer_phone?.value,
        card_number: form.card_number?.value,
      };
      await new Promise((r) => setTimeout(r, 700)); // feel of a payment gateway
      const order = await api('/orders', { method: 'POST', body });
      const had = cart.items();
      cart.clear();
      success(order, had);
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = `Place order · ${money(cart.total())}`;
    }
  });
}

function success(order, items) {
  const digital = items.filter((i) => i.category === 'notes');
  root.innerHTML = `
    <div class="max-w-2xl mx-auto panel p-8 text-center relative overflow-hidden">
      <div class="absolute -top-4 -right-6 verified-stamp text-lg px-4 py-2 bg-card rotate-[12deg]">PAID · DEMO</div>
      <div class="w-16 h-16 mx-auto rounded-full bg-mint border-2 border-ink grid place-items-center shadow-hard-sm">${icon(ICONS.check, 'w-8 h-8')}</div>
      <h2 class="text-4xl font-black mt-5">Order #${order.order_id} placed</h2>
      <p class="mt-2 text-muted">Reference <span class="font-mono">${h(order.payment_ref)}</span> · ${money(order.total)}</p>
      <div class="mt-6 text-left space-y-3">
        ${digital.length ? `<div class="panel-flat bg-mint/60 p-4"><b>${digital.length} PDF${digital.length > 1 ? 's' : ''} unlocked.</b> Download them now or any time from your dashboard.</div>` : ''}
        ${items.length > digital.length ? '<div class="panel-flat bg-highlight/50 p-4"><b>Meetup items:</b> the seller will set a campus meetup. Confirm in your dashboard once you have the item.</div>' : ''}
      </div>
      <div class="mt-8 flex flex-wrap gap-3 justify-center">
        <button class="btn btn-yellow" id="invoice-btn">${icon(ICONS.invoice, 'w-4 h-4')} Download invoice</button>
        <a href="/dashboard.html#orders" class="btn btn-primary">Go to my orders</a>
      </div>
    </div>`;
  document.getElementById('invoice-btn').addEventListener('click', () =>
    downloadFile(`/orders/${order.order_id}/invoice`, `EduMarket-Invoice-${order.order_id}.pdf`).catch((err) => toast(err.message, 'error')));
}

render();
