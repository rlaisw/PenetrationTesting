import { test, expect } from '@playwright/test';

test('E2E-02 recon, scan, verify, and report', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in as Alice' }).click();
  await page.getByRole('button', { name: 'Submit and approve' }).click();
  await page.getByRole('button', { name: 'Start recon' }).click();
  await expect(page.locator('li', { hasText: 'recon: completed' }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Start scan' }).click();
  await expect(page.locator('li', { hasText: 'scan: completed' }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.locator('li', { hasText: 'verify: completed' }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Build report' }).click();
  await expect(page.getByText(/initial/)).toBeVisible();
});

test('E2E-11 report view has no write route', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in as Alice' }).click();
  const response = await page.request.put('/reports/anything');
  expect([404, 405]).toContain(response.status());
});
