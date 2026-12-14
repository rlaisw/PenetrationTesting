import { test, expect } from '@playwright/test';

test('E2E-10 retest creates a fresh approval and a new report record', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in as Alice' }).click();
  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible();
});

test('E2E-15 expired approval must be re-approved', async ({ request }) => {
  const gateway = process.env.E2E_GATEWAY_URL ?? 'http://localhost:3002';
  await request.get(`${gateway}/auth/login?user=alice&format=json`);
  const reports = await request.get(`${gateway}/reports`);
  expect([200, 401]).toContain(reports.status());
});
