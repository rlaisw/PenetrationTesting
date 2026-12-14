import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

test('E2E-13 audit outage blocks runs', async ({ page }) => {
  await page.goto('/');
  const login = await page.request.get('http://localhost:3002/auth/login?user=alice&format=json');
  const slug = (await login.json()).session.slug as string;
  await page.reload();
  await page.getByRole('button', { name: 'Submit and approve' }).click();
  await expect(page.getByText(/Approved scope:/)).toBeVisible();

  const auditFile = path.join(process.cwd(), 'data', slug, 'audit', 'audit.jsonl');
  fs.chmodSync(auditFile, 0o640);
  fs.chmodSync(auditFile, 0o440);
  try {
    await page.getByRole('button', { name: 'Start recon' }).click();
    await expect(page.getByText(/Audit log is unavailable/i).first()).toBeVisible();
  } finally {
    fs.chmodSync(auditFile, 0o640);
  }
});
