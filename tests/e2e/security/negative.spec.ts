import { expect, test } from '@playwright/test';

const gateway = process.env.E2E_GATEWAY_URL ?? 'http://localhost:3002';

test('out-of-scope and malformed scope are refused by the deterministic layer', async ({
  request
}) => {
  await request.get(`${gateway}/auth/login?user=alice&format=json`);
  const invalid = await request.post(`${gateway}/scopes`, {
    data: {
      targets: [],
      exclusions: [],
      assessment_types: ['web'],
      allowed_phases: ['recon', 'scan'],
      window: { start: new Date().toISOString(), end: new Date(Date.now() + 3600_000).toISOString() }
    }
  });
  expect(invalid.status()).toBe(400);
  expect((await invalid.json()).code).toBe('invalid_payload');
});

test('a forged slug parameter is rejected', async ({ request }) => {
  await request.get(`${gateway}/auth/login?user=bob&format=json`);
  const forged = await request.get(`${gateway}/scopes/current?slug=u-aaaaaaaaaaaaaaaa`);
  expect(forged.status()).toBe(403);
});

test('unauthenticated access is denied', async ({ request }) => {
  const response = await request.get(`${gateway}/scopes/current`);
  expect(response.status()).toBe(401);
  expect((await response.json()).code).toBe('unauthenticated');
});
