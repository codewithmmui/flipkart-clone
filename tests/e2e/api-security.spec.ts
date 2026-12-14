import { expect, test } from '@playwright/test';
import { H, loginAs } from './helpers';

test.describe('API security', () => {
  test('state-changing requests without the CSRF header are rejected', async ({ request }) => {
    const r = await request.post('/api/cart/items', { data: { variantId: 'x', quantity: 1 } });
    expect(r.status()).toBe(403);
  });

  test('protected and admin routes require auth', async ({ request }) => {
    expect((await request.get('/api/orders')).status()).toBe(401);
    expect((await request.get('/api/admin/stats')).status()).toBe(401);
  });

  test('a customer cannot read another user\'s order', async ({ page }) => {
    await loginAs(page, 'customer@kartzy.demo');
    const r = await page.request.get('/api/orders/cmxnotarealorderid000000');
    expect([403, 404]).toContain(r.status());
  });

  test('validation rejects unknown fields and SQL-ish input is harmless', async ({ request }) => {
    const r = await request.post('/api/auth/otp/request', { headers: H, data: { identifier: 'a@b.co', isAdmin: true } });
    expect(r.status()).toBe(400);
    const s = await request.get(`/api/search?q=${encodeURIComponent("' OR 1=1; DROP TABLE \"Product\"; --")}`);
    expect(s.status()).toBeLessThan(500);
    expect((await request.get('/api/products?limit=1')).ok()).toBeTruthy();
  });

  test('payment verification rejects a forged signature', async ({ page }) => {
    await loginAs(page, 'customer@kartzy.demo');
    const r = await page.request.post('/api/payments/verify', { headers: H, data: { paymentId: 'cmxfake', providerOrderId: 'order_fake', providerPaymentId: 'pay_fake', signature: 'deadbeef' } });
    expect(r.status()).toBeGreaterThanOrEqual(400);
    expect(r.status()).toBeLessThan(500);
  });

  test('security headers are present', async ({ request }) => {
    const r = await request.get('/');
    const h = r.headers();
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['content-security-policy']).toContain("default-src 'self'");
  });
});
