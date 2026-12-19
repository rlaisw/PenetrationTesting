import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';

test('live start is refused when a mandatory role is missing', () => {
  test.skip(process.env.LIVE_PACKAGES !== '1', 'set LIVE_PACKAGES=1 for role-gate checks');
  const result = (() => {
    try {
      execFileSync('npx', ['tsx', 'apps/orchestrator/src/server.ts'], {
        encoding: 'utf8',
        timeout: 30_000,
        env: {
          PATH: process.env.PATH,
          NODE_ENV: 'development',
          AUTH_MODE: 'fake',
          LIVE_PACKAGES: '1',
          ORCHESTRATOR_PORT: '0',
          STRIX_COMMAND: 'strix',
          ARTEX_URL: '',
          ARTEX_TOKEN: ''
        }
      });
      return { failed: false, out: '' };
    } catch (error) {
      const e = error as { stdout?: string; stderr?: string };
      return { failed: true, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
    }
  })();
  expect(result.failed).toBe(true);
  expect(result.out).toContain('mandatory role artex');
});
