import { expect, test } from '@playwright/test';
import { emptyCart } from './helpers';

test.describe('Product details', () => {
  test.beforeEach(async ({ page }) => { await page.goto('/c/mobiles'); });

  test('shows gallery, price, offers, specs and reviews', async ({ page }) => {
    await page.getByTestId('product-row').first().getByRole('link').first().click();
    await expect(page).toHaveURL(/\/p\//);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to cart' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Buy now' }).first()).toBeVisible();
    await expect(page.getByText(/Available offers/i)).toBeVisible();
    await expect(page.getByText(/Specifications/i).first()).toBeVisible();
    await expect(page.getByText(/Ratings & Reviews/i).first()).toBeVisible();
    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(ld.join('')).toContain('"@type":"Product"');
  });

  test('pincode check returns a delivery estimate', async ({ page }) => {
    await page.getByTestId('product-row').first().getByRole('link').first().click();
    const pin = page.getByPlaceholder('Enter Delivery Pincode');
    await pin.fill('560034');
    await pin.press('Enter');
    await expect(page.getByText(/Delivery by/i).first()).toBeVisible();
  });

  test('add to cart updates the cart badge', async ({ page }) => {
    await emptyCart(page);
    await page.getByTestId('product-row').first().getByRole('link').first().click();
    await page.getByRole('button', { name: 'Add to cart' }).first().click();
    await expect(page.getByRole('link', { name: 'Cart, 1 items' }).first()).toBeVisible();
    await emptyCart(page);
  });
});
