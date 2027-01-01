import { expect, test } from '@playwright/test';
import { testAccount } from '../helpers/env';

test.describe('ShopGate UI', () => {
  test('the catalogue shows the seeded products with prices', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Catalogue' })).toBeVisible();
    const cards = page.getByTestId('product-card');
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeGreaterThanOrEqual(5);
    await expect(cards.first()).toContainText(/\d+\.\d{2} EUR/);
  });

  test('a product opens from the catalogue with its name and price', async ({ page }) => {
    await page.goto('/');
    const firstLink = page.getByTestId('product-card').first().getByRole('link');
    const name = (await firstLink.textContent())?.trim() ?? '';
    await firstLink.click();
    await expect(page.getByTestId('product-name')).toHaveText(name);
    await expect(page.getByTestId('product-price')).toContainText('EUR');
  });

  test('the test account can sign in, add to the cart and place an order', async ({ page }) => {
    const { email, password } = testAccount();
    await page.goto('/login.html');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByTestId('sign-in').click();

    await expect(page.getByTestId('account')).toHaveText(`Signed in as ${email}`);
    await expect(page.getByRole('heading', { name: 'Your cart' })).toBeVisible();

    await page.goto('/product.html?id=1');
    await expect(page.getByTestId('product-name')).not.toHaveText('Loading...');
    await page.getByTestId('add-to-cart').click();
    await expect(page.locator('#status')).toContainText('added to cart');

    await page.goto('/cart.html');
    await expect(page.getByTestId('cart-items').locator('li')).toHaveCount(1);
    await page.getByTestId('place-order').click();
    await expect(page.locator('#status')).toContainText(/Order \d+ placed for \d+\.\d{2} EUR/);
  });

  test('an unknown product id shows a clear message instead of a blank page', async ({ page }) => {
    await page.goto('/product.html?id=9999');
    await expect(page.locator('#status')).toContainText('Product not found');
  });
});
