import { test, expect } from '@playwright/test';

test('E2E-01 login and submit a valid scope', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in as Alice' }).click();
  await expect(page.getByRole('heading', { name: 'Submit scope' })).toBeVisible();
  await page.getByRole('button', { name: 'Submit and approve' }).click();
  await expect(page.getByText(/Approved scope:/)).toBeVisible();
});

test('E2E-03 invalid scope is rejected with a clear message', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in as Alice' }).click();
  await page.getByLabel('Targets (comma separated)').fill('');
  await page.getByRole('button', { name: 'Submit and approve' }).click();
  await expect(page.getByText(/scope needs at least one target/i)).toBeVisible();
});
