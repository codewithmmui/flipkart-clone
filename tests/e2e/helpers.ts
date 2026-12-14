import { expect, type Page } from '@playwright/test';

const H = { 'x-requested-with': 'kartzy' };

/** Logs in through the demo OTP API (shares cookies with the page's browser context). */
export async function loginAs(page: Page, email: string) {
  const req = await page.request.post('/api/auth/otp/request', { headers: H, data: { identifier: email } });
  expect(req.ok(), 'OTP request').toBeTruthy();
  const { demoOtp } = await req.json();
  expect(demoOtp, 'demo OTP exposed (run the API with DEMO_EXPOSE_OTP=true outside production)').toBeTruthy();
  const res = await page.request.post('/api/auth/otp/verify', { headers: H, data: { identifier: email, code: demoOtp } });
  expect(res.ok(), 'OTP verify').toBeTruthy();
}

export async function emptyCart(page: Page) {
  const cart = await (await page.request.get('/api/cart')).json();
  for (const i of cart.items ?? []) await page.request.delete(`/api/cart/items/${i.id}`, { headers: H });
  if (cart.coupon) await page.request.delete('/api/cart/coupon', { headers: H });
}

export const rupees = (s: string) => Number(s.replace(/[^\d]/g, ''));
export { H };
