import { test, expect } from '@playwright/test';

const gateway = process.env.GATEWAY_URL ?? 'http://localhost:3002';

async function login(user: string): Promise<string | null> {
  try {
    const response = await fetch(`${gateway}/auth/login?user=${user}&format=json`, { redirect: 'manual' });
    if (!response.ok && response.status !== 302) return null;
    const cookie = response.headers.get('set-cookie');
    return cookie ? cookie.split(';')[0] : null;
  } catch {
    return null;
  }
}

test('a user cannot read another user report', async () => {
  test.skip(process.env.LIVE_PACKAGES !== '1', 'set LIVE_PACKAGES=1 after a live acceptance run');
  const alice = await login('alice');
  const bob = await login('bob');
  test.skip(!alice || !bob, 'gateway not running with fake auth');

  const listed = await fetch(`${gateway}/reports`, { headers: { cookie: alice! } });
  expect(listed.status).toBe(200);
  const body = (await listed.json()) as { reports?: { report_id?: string; id?: string }[] };
  const first = body.reports?.[0];
  test.skip(!first, 'no report available yet');
  const id = first?.report_id ?? first?.id;
  const cross = await fetch(`${gateway}/reports/${id}/summary`, { headers: { cookie: bob! } });
  expect([403, 404]).toContain(cross.status);
});
