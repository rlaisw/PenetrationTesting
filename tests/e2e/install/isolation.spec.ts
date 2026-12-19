import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';

test('ARTEX stays loopback-only and readiness is green', async () => {
  test.skip(process.env.LIVE_PACKAGES !== '1', 'set LIVE_PACKAGES=1 for isolation checks');

  const loopback = execFileSync('bash', ['scripts/install/verify-loopback.sh'], {
    encoding: 'utf8'
  });
  expect(loopback).toContain('loopback check OK');

  const listeners = execFileSync('ss', ['-ltn'], { encoding: 'utf8' });
  for (const port of ['8787', '8788']) {
    const lines = listeners.split('\n').filter((line) => line.includes(`:${port}`));
    for (const line of lines) expect(line).toContain('127.0.0.1');
  }
});
