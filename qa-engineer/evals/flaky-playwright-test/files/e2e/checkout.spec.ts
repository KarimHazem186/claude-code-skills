import { test, expect } from '@playwright/test';

const USER = { email: 'buyer@test.com', password: 'Test1234!' };

async function login(page) {
  await page.goto('/login');
  await page.fill('#email', USER.email);
  await page.fill('#password', USER.password);
  await page.click('button[type=submit]');
  await page.waitForTimeout(2000);
}

test('adds a cake to the cart', async ({ page }) => {
  await login(page);
  await page.goto('/products/chocolate-cake');
  await page.click('text=Add to cart');
  await page.waitForTimeout(1500);
  const badge = await page.locator('header > div > nav > a:nth-child(3) > span').textContent();
  expect(badge).toBe('1');
});

test('checks out the cart', async ({ page }) => {
  await login(page);
  await page.goto('/products/croissant');
  await page.click('text=Add to cart');
  await page.goto('/cart');
  await page.click('text=Pay');
  await page.waitForTimeout(3000);
  expect(await page.locator('.toast').textContent()).toBe('Order placed');
  const rows = await page.locator('table tr').count();
  expect(rows).toBe(2);
});
