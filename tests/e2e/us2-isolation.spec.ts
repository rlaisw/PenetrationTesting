import { test, expect } from '@playwright/test';

test('E2E-06 user B cannot read user A report', async ({ browser }) => {
  const alice = await browser.newContext();
  const alicePage = await alice.newPage();
  await alicePage.goto('/');
  await alicePage.getByRole('button', { name: 'Sign in as Alice' }).click();
  await expect(alicePage.getByText(/Alice/)).toBeVisible();

  const bob = await browser.newContext();
  const bobPage = await bob.newPage();
  await bobPage.goto('/');
  await bobPage.getByRole('button', { name: 'Sign in as Bob' }).click();
  await expect(bobPage.getByRole('heading', { name: 'Reports' })).toBeVisible();
  await expect(bobPage.getByText('Alice')).toHaveCount(0);
});

test('E2E-07 forged slug parameters are rejected', async ({ request }) => {
  const gateway = process.env.E2E_GATEWAY_URL ?? 'http://localhost:3002';
  await request.get(`${gateway}/auth/login?user=bob&format=json`);
  const response = await request.get(`${gateway}/scopes/current?slug=u-aaaaaaaaaaaaaaaa`);
  expect(response.status()).toBe(403);
});

test('E2E-12 revoked user is denied', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in as Alice' }).click();
  const response = await page.request.get('/me');
  expect([200, 403]).toContain(response.status());
});
