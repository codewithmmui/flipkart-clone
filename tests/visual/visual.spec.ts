import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'fs';
import { join } from 'path';

/**
 * Visual regression: pixel comparison against committed baselines in visual/__snapshots__
 * (create/refresh them with `npm run test:e2e -- --update-snapshots`). Moving content
 * (auto-rotating hero, countdowns) is masked. Also writes full-page captures to
 * docs/visual-comparison/ for side-by-side review with docs/reference-screenshots/.
 */
const OUT = join(__dirname, '..', '..', 'docs', 'visual-comparison');
mkdirSync(OUT, { recursive: true });

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.addStyleTag({ content: '*{caret-color:transparent!important;scroll-behavior:auto!important}' });
  await page.evaluate(async () => { await document.fonts.ready; });
  // trigger lazy images, then return to top
  await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
  await page.waitForLoadState('networkidle');
}
const moving = (page: Page) => [page.getByLabel('Time left'), page.locator('[aria-roledescription="carousel"]'), page.locator('[data-moving]')];

test.describe('Visual regression', () => {
  test('header', async ({ page }) => {
    await page.goto('/');
    await settle(page);
    await expect(page.locator('header').first()).toHaveScreenshot('header.png', { mask: moving(page) });
  });

  test('homepage above the fold', async ({ page }, info) => {
    await page.goto('/');
    await settle(page);
    await expect(page).toHaveScreenshot('home-fold.png', { mask: moving(page) });
    await page.screenshot({ path: join(OUT, `home-${info.project.name}.png`), fullPage: true });
  });

  test('product listing', async ({ page }, info) => {
    await page.goto('/c/mobiles');
    await settle(page);
    await expect(page).toHaveScreenshot('listing.png', { mask: moving(page) });
    await page.screenshot({ path: join(OUT, `listing-${info.project.name}.png`), fullPage: false });
  });

  test('search results', async ({ page }, info) => {
    await page.goto('/search?q=iphone');
    await settle(page);
    await page.screenshot({ path: join(OUT, `search-${info.project.name}.png`), fullPage: false });
    await expect(page).toHaveScreenshot('search.png', { mask: moving(page) });
  });

  test('product details', async ({ page }, info) => {
    await page.goto('/p/samsung-galaxy-s8-mint-green-128-gb-d74ae8');
    await settle(page);
    await expect(page).toHaveScreenshot('product.png', { mask: moving(page) });
    await page.screenshot({ path: join(OUT, `product-${info.project.name}.png`), fullPage: false });
  });

  test('footer', async ({ page }) => {
    await page.goto('/pages/about');
    await settle(page);
    await expect(page.locator('footer')).toHaveScreenshot('footer.png');
  });
});
