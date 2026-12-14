import { expect, test } from '@playwright/test';

test.describe('Mobile experience', () => {
  test.skip(({ isMobile }) => !isMobile, 'mobile project only');

  test('bottom navigation and compact header', async ({ page }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Primary' });
    await expect(nav).toBeVisible();
    for (const t of ['Home', 'Categories', 'Account', 'Cart']) await expect(nav.getByText(t, { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });

  test('filter bottom sheet opens on listings', async ({ page }) => {
    await page.goto('/c/mobiles');
    await page.getByRole('button', { name: /^Filter/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('sticky Add to cart / Buy now bar on product pages', async ({ page }) => {
    await page.goto('/c/mobiles');
    await page.getByTestId('product-row').or(page.getByTestId('product-tile')).first().getByRole('link').first().click();
    await page.mouse.wheel(0, 1500);
    const buy = page.getByRole('button', { name: 'Buy now' }).last();
    await expect(buy).toBeInViewport();
  });
});

const WIDTHS = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
const PAGES = ['/', '/c/mobiles', '/search?q=shoes', '/cart', '/categories', '/login'];
test.describe('No horizontal overflow at any required width', () => {
  test.skip(({ isMobile }) => isMobile, 'runs once, in the desktop project');
  for (const w of WIDTHS) {
    test(`${w}px`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 900 });
      const offenders: string[] = [];
      for (const path of PAGES) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (over > 1) offenders.push(`${path} overflows by ${over}px`);
      }
      const pdp = await page.request.get('/api/products?limit=1');
      const slug = (await pdp.json()).items[0].slug;
      await page.goto(`/p/${slug}`);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 1) offenders.push(`/p/${slug} overflows by ${over}px`);
      expect(offenders).toEqual([]);
    });
  }
});
