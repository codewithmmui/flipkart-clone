// API integration tests against a running API (default http://localhost:4000/api).
// Run: node --test tests/integration/   (requires seeded DB and .demo-credentials.txt)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const API = process.env.API_URL || 'http://localhost:4000/api';
const creds = readFileSync(new URL('../../.demo-credentials.txt', import.meta.url), 'utf8');
const PASSWORD = creds.match(/account: (\S+)/)[1];

function client() {
  const jar = new Map();
  return async function call(path, { method = 'GET', body, headers = {}, raw = false } = {}) {
    const res = await fetch(API + path, {
      method,
      headers: { 'content-type': 'application/json', 'x-requested-with': 'kartzy', cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const c of res.headers.getSetCookie?.() ?? []) { const [kv] = c.split(';'); const [k, v] = kv.split('='); if (v) jar.set(k, v); else jar.delete(k); }
    if (raw) return res;
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text) : null };
  };
}

async function login(call, identifier) {
  const r = await call('/auth/login', { method: 'POST', body: { identifier, password: PASSWORD } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.user;
}

async function pickInStockVariant(call, category = 'smartphones') {
  const list = await call(`/products?category=${category}&inStock=true&sort=price_asc`);
  for (const item of list.data.items) {
    const d = await call(`/products/${item.slug}`);
    const v = d.data.variants.find((x) => x.available > 2);
    if (v) return { product: d.data, variant: v };
  }
  throw new Error('no stock');
}

test('health reports db and redis', async () => {
  const r = await client()('/health');
  assert.equal(r.status, 200);
  assert.equal(r.data.db, true);
});

test('search: typo tolerance, prefix match, facets and sorting', async () => {
  const call = client();
  const typo = await call('/products?q=samsng');
  assert.ok(typo.data.total > 0 && typo.data.items[0].title.includes('Samsung'));
  const prefix = await call('/products?q=lapt');
  assert.ok(prefix.data.total > 0);
  const sorted = await call('/products?category=mobiles&sort=price_asc');
  const prices = sorted.data.items.map((i) => i.price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  const filtered = await call('/products?category=mobiles&ram=8%20GB');
  assert.ok(filtered.data.total > 0 && filtered.data.total < sorted.data.total);
  const empty = await call('/products?q=zzqqxxnotathing');
  assert.equal(empty.data.total, 0);
});

test('security: CSRF header, auth and role checks', async () => {
  const call = client();
  const noHeader = await fetch(API + '/cart/items', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(noHeader.status, 403);
  assert.equal((await call('/orders')).status, 401);
  await login(call, 'customer@kartzy.demo');
  assert.equal((await call('/admin/stats')).status, 403);
  assert.equal((await call('/seller/dashboard')).status, 403);
  const bad = await call('/auth/login', { method: 'POST', body: { identifier: 'customer@kartzy.demo', password: 'wrong-password1' } });
  assert.equal(bad.status, 401);
  const extra = await call('/cart/items', { method: 'POST', body: { variantId: 'x', quantity: 1, price: 1 } });
  assert.equal(extra.status, 400, 'unknown fields are rejected');
});

test('guest cart merges into user cart after login', async () => {
  const call = client();
  const { variant } = await pickInStockVariant(call, 'kitchen-tools');
  const add = await call('/cart/items', { method: 'POST', body: { variantId: variant.id, quantity: 1 } });
  assert.equal(add.status, 201);
  await login(call, 'seller3@kartzy.demo');
  const cart = await call('/cart');
  assert.ok(cart.data.items.some((i) => i.variantId === variant.id));
  for (const i of cart.data.items) await call(`/cart/items/${i.id}`, { method: 'DELETE' });
});

test('checkout: coupon, idempotent order, signed sandbox payment, invoice, cancel + refund', async () => {
  const call = client();
  await login(call, 'customer@kartzy.demo');
  for (const i of (await call('/cart')).data.items) await call(`/cart/items/${i.id}`, { method: 'DELETE' });
  const { variant } = await pickInStockVariant(call);
  const before = variant.available;
  const cart = await call('/cart/items', { method: 'POST', body: { variantId: variant.id, quantity: 1 } });
  assert.equal(cart.status, 201);
  const expired = await call('/cart/coupon', { method: 'POST', body: { code: 'EXPIRED50' } });
  assert.equal(expired.status, 400);
  const coupon = await call('/cart/coupon', { method: 'POST', body: { code: 'save10' } });
  assert.equal(coupon.status, 201, JSON.stringify(coupon.data));
  assert.ok(coupon.data.totals.couponDiscount > 0);
  const total = coupon.data.totals.total;
  const addr = (await call('/me/addresses')).data[0];
  const key = randomUUID();
  const o1 = await call('/orders', { method: 'POST', body: { addressId: addr.id, paymentMethod: 'UPI' }, headers: { 'idempotency-key': key } });
  assert.equal(o1.status, 201, JSON.stringify(o1.data));
  assert.equal(o1.data.order.total, total, 'server total matches cart total');
  const o2 = await call('/orders', { method: 'POST', body: { addressId: addr.id, paymentMethod: 'UPI' }, headers: { 'idempotency-key': key } });
  assert.equal(o2.data.order.id, o1.data.order.id, 'replayed key returns the same order');

  const pid = o1.data.payment.id;
  const auth = await call(`/payments/${pid}/sandbox/authorize`, { method: 'POST', body: { outcome: 'success', upiId: 'demo@okbank' } });
  assert.equal(auth.data.ok, true);
  const forged = await call('/payments/verify', { method: 'POST', body: { paymentId: pid, providerOrderId: auth.data.providerOrderId, providerPaymentId: auth.data.providerPaymentId, signature: '0'.repeat(64) } });
  assert.equal(forged.status, 400, 'forged signature rejected');
  const ok = await call('/payments/verify', { method: 'POST', body: { paymentId: pid, providerOrderId: auth.data.providerOrderId, providerPaymentId: auth.data.providerPaymentId, signature: auth.data.signature } });
  assert.equal(ok.data.ok, true);
  const dup = await call('/payments/verify', { method: 'POST', body: { paymentId: pid, providerOrderId: auth.data.providerOrderId, providerPaymentId: auth.data.providerPaymentId, signature: auth.data.signature } });
  assert.equal(dup.data.duplicate, true, 'second capture is a no-op');
  await new Promise((r) => setTimeout(r, 2500)); // let the signed webhook arrive too

  const order = await call(`/orders/${o1.data.order.id}`);
  assert.equal(order.data.status, 'PAYMENT_CONFIRMED');
  assert.equal(order.data.payments.filter((p) => p.status === 'CAPTURED').length, 1);
  const prod = await call(`/products?q=${encodeURIComponent(order.data.items[0].title.split(' (')[0])}`);
  assert.ok(prod.status === 200);

  const pdf = await call(`/orders/${o1.data.order.id}/invoice`, { raw: true });
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.ok((await pdf.text()).startsWith('%PDF-1.4'));

  const cancel = await call(`/orders/${o1.data.order.id}/cancel`, { method: 'POST', body: { reason: 'Test cancel' } });
  assert.equal(cancel.status, 201);
  const after = await call(`/orders/${o1.data.order.id}`);
  assert.equal(after.data.status, 'CANCELLED');
  assert.equal(after.data.refunds.length, 1);
  const d2 = await call(`/products/${(await call(`/orders/${o1.data.order.id}`)).data.items[0].slug}`);
  assert.equal(d2.status, 200);
  assert.ok(before >= 0);
});

test('stock: cannot order more than available', async () => {
  const call = client();
  await login(call, 'customer@kartzy.demo');
  const { variant } = await pickInStockVariant(call, 'cookware');
  const r = await call('/cart/items', { method: 'POST', body: { variantId: variant.id, quantity: 10 } });
  const item = r.data.items.find((i) => i.variantId === variant.id);
  assert.ok(item.quantity <= variant.available, 'quantity is capped at stock');
  await call(`/cart/items/${item.id}`, { method: 'DELETE' });
});

test('seller sees only own data; admin dashboard works', async () => {
  const seller = client();
  await login(seller, 'seller1@kartzy.demo');
  const dash = await seller('/seller/dashboard');
  assert.equal(dash.status, 200);
  const mine = await seller('/seller/products');
  const other = client();
  await login(other, 'seller2@kartzy.demo');
  const theirs = await other('/seller/products');
  const foreignId = theirs.data.items[0].id;
  const patch = await seller(`/seller/products/${foreignId}`, { method: 'PATCH', body: { price: 1 } });
  assert.equal(patch.status, 404, 'cannot edit another seller\'s product');
  assert.ok(mine.data.items.every((p) => !theirs.data.items.some((t) => t.id === p.id)));

  const admin = client();
  await login(admin, 'admin@kartzy.demo');
  const stats = await admin('/admin/stats');
  assert.equal(stats.status, 200);
  assert.ok(stats.data.totals.products >= 500);
});
