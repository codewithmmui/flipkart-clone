import { expect, test } from '@playwright/test';

test.describe('Search', () => {
  test('autocomplete suggests products while typing', async ({ page }) => {
    await page.goto('/');
    const box = page.getByPlaceholder('Search for Products, Brands and More').first();
    await box.fill('sams');
    await expect(page.getByRole('listbox').or(page.getByRole('option')).first()).toBeVisible();
    await expect(page.getByRole('option').filter({ hasText: /Samsung/i }).first()).toBeVisible();
  });

  test('typo-tolerant search finds Samsung for "samsng"', async ({ page }) => {
    await page.goto('/search?q=samsng');
    await expect(page.getByTestId('product-row').or(page.getByTestId('product-tile')).first()).toContainText(/Samsung/i);
  });

  test('submitting the search box records a recent search', async ({ page }) => {
    await page.goto('/');
    const box = page.getByPlaceholder('Search for Products, Brands and More').first();
    await box.fill('laptop');
    await box.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=laptop/);
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByPlaceholder('Search for Products, Brands and More').first().click();
    const list = page.locator('#search-suggestions');
    await expect(list).toContainText('Recent searches');
    await expect(list.getByRole('option').filter({ hasText: /^laptop$/ }).first()).toBeVisible();
  });

  test('no-results page offers recommendations', async ({ page }) => {
    await page.goto('/search?q=zzqqxxnothing');
    await expect(page.getByText(/no results|couldn.t find|Sorry/i).first()).toBeVisible();
    await expect(page.getByTestId('product-tile').first()).toBeVisible();
  });
});
