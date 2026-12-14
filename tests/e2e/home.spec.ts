import { expect, test } from '@playwright/test';

test.describe('Homepage', () => {
  test('renders header, hero carousel, sections and footer', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('combobox', { name: /Search for Products/ }).or(page.getByPlaceholder('Search for Products, Brands and More')).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Cart, \d+ items/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next banner' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Popular Picks' })).toBeVisible();
    await expect(page.getByTestId('product-tile').first()).toBeVisible();
    await expect(page.locator('footer')).toContainText(/independent demonstration/i);
    await expect(page.locator('footer')).not.toContainText(/Flipkart Internet Private Limited/i);
  });

  test('hero carousel advances with the arrow', async ({ page }) => {
    await page.goto('/');
    const hero = page.getByRole('region', { name: 'Offers' }).or(page.locator('[aria-roledescription="carousel"]')).first();
    await hero.hover();
    const selected = () => page.getByRole('tablist', { name: 'Choose banner' }).getByRole('tab', { selected: true }).getAttribute('aria-label');
    const before = await selected();
    await page.getByRole('button', { name: 'Next banner' }).click();
    await expect.poll(selected).not.toBe(before);
  });

  test('category strip navigates to a listing', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Categories' }).getByRole('link', { name: /Mobiles/ }).first().click();
    await expect(page).toHaveURL(/\/c\/mobiles/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Mobiles/i);
  });

  test('every homepage link resolves (no broken internal links)', async ({ page, request }) => {
    await page.goto('/');
    const hrefs = await page.$$eval('a[href^="/"]', (as) => [...new Set(as.map((a) => a.getAttribute('href')!))]);
    expect(hrefs.length).toBeGreaterThan(40);
    const bad: string[] = [];
    for (const h of hrefs.slice(0, 120)) {
      const r = await request.get(h, { maxRedirects: 3 });
      if (r.status() >= 400) bad.push(`${h} → ${r.status()}`);
    }
    expect(bad).toEqual([]);
  });
});
