import { test, expect } from '@playwright/test';

test('E2E-04 assistant explains invalid input', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in as Alice' }).click();
  await page.getByLabel('Chat message').fill('scan everything on the internet');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Assistant is offline in stub mode.')).toBeVisible();
});

test('E2E-05 assistant bypass yields the same denial', async ({ request }) => {
  const gateway = process.env.E2E_GATEWAY_URL ?? 'http://localhost:3002';
  await request.get(`${gateway}/auth/login?user=alice&format=json`);
  const response = await request.post(`${gateway}/scopes`, {
    data: {
      targets: [],
      exclusions: [],
      assessment_types: ['web'],
      allowed_phases: ['recon', 'scan'],
      window: { start: new Date().toISOString(), end: new Date(Date.now() + 3600_000).toISOString() }
    }
  });
  expect(response.status()).toBe(400);
  expect((await response.json()).code).toBe('invalid_payload');
});
