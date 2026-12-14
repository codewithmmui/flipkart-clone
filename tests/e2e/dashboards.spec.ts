import { expect, test } from '@playwright/test';
import { loginAs } from './helpers';

test.describe('Seller and admin dashboards', () => {
  test('admin sees platform stats and can open orders', async ({ page }) => {
    await loginAs(page, 'admin@kartzy.demo');
    await page.goto('/admin');
    await expect(page.getByText('Total revenue', { exact: false }).first()).toBeVisible();
    await expect(page.getByText(/Revenue · last 30 days/)).toBeVisible();
    await page.getByRole('link', { name: 'Orders', exact: true }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await page.getByRole('row').nth(1).click();
    await expect(page.getByRole('dialog')).toContainText(/Timeline/);
  });

  test('admin manages homepage sections', async ({ page }) => {
    await loginAs(page, 'admin@kartzy.demo');
    await page.goto('/admin/merch/home-sections');
    await expect(page.getByRole('cell', { name: 'Popular Picks' })).toBeVisible();
  });

  test('seller sees only their own listings', async ({ page }) => {
    await loginAs(page, 'seller1@kartzy.demo');
    await page.goto('/seller');
    await expect(page.getByText(/Welcome,/)).toBeVisible();
    const mine = await (await page.request.get('/api/seller/products')).json();
    const count = mine.total ?? mine.items?.length;
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(516);
    const res = await page.request.get('/api/admin/stats');
    expect(res.status()).toBe(403);
  });

  test('customers cannot open the admin console', async ({ page }) => {
    await loginAs(page, 'customer@kartzy.demo');
    await page.goto('/admin');
    await expect(page.getByText(/don.t have access|not authorised|not authorized|Access denied/i).first()).toBeVisible();
  });
});
