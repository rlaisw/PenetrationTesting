import { expect, test } from '@playwright/test';

test('pilot: two users complete the scope loop without mixing artifacts', async ({ browser }) => {
  for (const user of ['alice', 'bob']) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: `Sign in as ${user === 'alice' ? 'Alice' : 'Bob'}` }).click();
    await expect(page.getByRole('heading', { name: 'Submit scope' })).toBeVisible();
    await page.getByRole('button', { name: 'Submit and approve' }).click();
    await expect(page.getByText(/Approved scope:/)).toBeVisible();
    await expect(page.getByText(user === 'alice' ? 'Alice' : 'Bob')).toBeVisible();
    await context.close();
  }
});
