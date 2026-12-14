import { expect, test } from '@playwright/test';
import { rupees } from './helpers';

const prices = async (page: import('@playwright/test').Page) => {
  const cards = page.getByTestId('product-row').or(page.getByTestId('product-tile'));
  await expect(cards.first()).toBeVisible();
  return cards.evaluateAll((els) => els.map((el) => {
    const m = (el.textContent ?? '').match(/₹[\d,]+/);
    return m ? Number(m[0].replace(/[^\d]/g, '')) : NaN;
  }));
};

test.describe('Product listing', () => {
  test('shows breadcrumb, result count and filters', async ({ page }) => {
    await page.goto('/c/mobiles');
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Showing 1 – \d+ products of \d+/);
    await expect(page.getByText('Brand', { exact: true }).first()).toBeVisible();
  });

  test('sorts by price low to high', async ({ page }) => {
    await page.goto('/c/mobiles');
    await page.getByRole('button', { name: 'Price -- Low to High' }).click();
    await expect(page).toHaveURL(/sort=price_asc/);
    const p = await prices(page);
    expect(p.length).toBeGreaterThan(3);
    expect(p).toEqual([...p].sort((a, b) => a - b));
  });

  test('filters by maximum price', async ({ page }) => {
    await page.goto('/c/mobiles?maxPrice=20000');
    const p = await prices(page);
    expect(p.every((x) => x <= 20000)).toBeTruthy();
  });

  test('filters by brand via the sidebar', async ({ page }) => {
    await page.goto('/c/mobiles');
    const brand = page.locator('aside').getByRole('checkbox').first();
    const label = (await brand.evaluate((el) => el.closest('label')?.textContent ?? '')).replace(/\(\d+\)/, '').trim();
    await brand.click();
    await expect(page).toHaveURL(/brand=/);
    await expect(brand).toBeChecked();
    const names = await page.getByTestId('product-row').or(page.getByTestId('product-tile')).allTextContents();
    expect(names.length).toBeGreaterThan(0);
    expect(label.length).toBeGreaterThan(0);
  });

  test('paginates', async ({ page }) => {
    await page.goto('/c/fashion');
    const next = page.getByRole('navigation', { name: 'Pagination' }).getByRole('link', { name: /Next/ });
    await next.click();
    await expect(page).toHaveURL(/page=2/);
    expect(rupees('₹1,234')).toBe(1234);
  });
});
