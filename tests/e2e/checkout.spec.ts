import { expect, test } from '@playwright/test';
import { emptyCart, H, loginAs } from './helpers';

test.describe('Cart → checkout → sandbox payment → tracking', () => {
  test('guest cart merges into the account after OTP login through the UI', async ({ page }) => {
    await page.goto('/search?q=samsung');
    await page.getByTestId('product-row').or(page.getByTestId('product-tile')).first().getByRole('link').first().click();
    await page.getByRole('button', { name: 'Add to cart' }).first().click();
    await expect(page.getByRole('link', { name: /Cart, [1-9]\d* items/ }).first()).toBeVisible();

    await page.goto('/login?next=/cart');
    await page.getByLabel('Enter Email / Mobile number').fill('customer@kartzy.demo');
    await page.getByRole('button', { name: 'Request OTP' }).click();
    const otp = (await page.getByText(/Your OTP is/).textContent())!.match(/(\d{6})/)![1];
    await page.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first().fill(otp);
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page).toHaveURL(/\/cart/);
    await expect(page.getByTestId('cart-item').first()).toBeVisible();
    await emptyCart(page);
  });

  test('applies a coupon, then rejects an invalid one', async ({ page }) => {
    await loginAs(page, 'customer@kartzy.demo');
    await emptyCart(page);
    const list = await (await page.request.get('/api/products?category=laptops&sort=price_desc&limit=1')).json();
    const p = list.items[0];
    const detail = await (await page.request.get(`/api/products/${p.slug}`)).json();
    const variant = detail.variants.find((v: { inStock: boolean }) => v.inStock) ?? detail.variants[0];
    await page.request.post('/api/cart/items', { headers: H, data: { variantId: variant.id, quantity: 1 } });
    const coupons = await (await page.request.get('/api/cart/coupons')).json();
    test.skip(!coupons.length, 'no active coupons in this database');

    await page.goto('/cart');
    await page.getByRole('button', { name: /Apply Coupon/ }).click();
    await page.getByLabel('Coupon code').fill('NOTAREALCODE');
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByRole('dialog')).toContainText(/invalid|not found|expired|not valid/i);
    await page.getByLabel('Coupon code').fill(coupons[0].code);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByText(new RegExp(`${coupons[0].code}.*applied`)).first()).toBeVisible();
    await emptyCart(page);
  });

  test('buy now → sandbox UPI payment → confirmation → order tracking', async ({ page }) => {
    await loginAs(page, 'customer@kartzy.demo');
    await emptyCart(page);
    await page.goto('/c/mobiles?inStock=1');
    await page.getByTestId('product-row').first().getByRole('link').first().click();
    await page.getByRole('button', { name: 'Buy now' }).first().click();
    await expect(page).toHaveURL(/\/checkout/);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: /^Pay ₹/ }).click();
    await expect(page).toHaveURL(/\/pay\//);
    await expect(page.getByText(/no real payment is made/i)).toBeVisible();
    await page.getByRole('button', { name: 'Simulate successful payment' }).click();
    await expect(page).toHaveURL(/\/orders\/.+\/confirmation/);
    await expect(page.getByText('Order placed successfully!')).toBeVisible();
    await expect(page.getByText(/Payment Confirmed/i).first()).toBeVisible();
    await page.getByRole('link', { name: 'Track order' }).click();
    await expect(page).toHaveURL(/\/account\/orders\/[^/]+$/);
    await expect(page.getByText('Order Placed').first()).toBeVisible();
    await expect(page.getByText('Payment Confirmed').first()).toBeVisible();
    const orderId = new URL(page.url()).pathname.split('/').pop();
    const invoice = await page.request.get(`/api/orders/${orderId}/invoice`);
    expect(invoice.status()).toBe(200);
    expect(invoice.headers()['content-type']).toContain('application/pdf');
  });

  test('failed sandbox payment does not confirm the order', async ({ page }) => {
    await loginAs(page, 'customer@kartzy.demo');
    await emptyCart(page);
    await page.goto('/c/mobiles?inStock=1');
    await page.getByTestId('product-row').nth(1).getByRole('link').first().click();
    await page.getByRole('button', { name: 'Buy now' }).first().click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: /^Pay ₹/ }).click();
    await page.getByRole('button', { name: 'Simulate failed payment' }).click();
    await expect(page.getByText(/failed|declined/i).first()).toBeVisible();
    await expect(page).not.toHaveURL(/confirmation/);
  });
});
