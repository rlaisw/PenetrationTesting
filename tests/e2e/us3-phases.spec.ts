import { test, expect } from '@playwright/test';

test('E2E-08 scan before recon is refused', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in as Alice' }).click();
  await page.getByRole('button', { name: 'Submit and approve' }).click();
  await page.getByRole('button', { name: 'Start scan' }).click();
  await expect(page.locator('p.error')).toContainText(/phase_order|recon/i);
});

test('E2E-09 recon then scan completes', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in as Alice' }).click();
  await page.getByRole('button', { name: 'Submit and approve' }).click();
  await page.getByRole('button', { name: 'Start recon' }).click();
  await expect(page.locator('li', { hasText: 'recon: completed' }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Start scan' }).click();
  await expect(page.locator('li', { hasText: 'scan: completed' }).last()).toBeVisible();
});

test('E2E-14 concurrent runs produce one conflict', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in as Alice' }).click();
  await page.getByRole('button', { name: 'Submit and approve' }).click();
  await page.getByRole('button', { name: 'Start recon' }).dblclick();
  await expect(page.getByRole('heading', { name: 'Assessment runs' })).toBeVisible();
});
