import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';

test('installer dry-run and readiness journey', async () => {
  test.skip(process.env.LIVE_PACKAGES !== '1', 'set LIVE_PACKAGES=1 for the live install journey');

  const plan = execFileSync(
    'npx',
    [
      'tsx',
      '-e',
      "import {loadManifest,planInstall,renderPlan} from '@pt/install'; console.log(renderPlan(planInstall(loadManifest('install/manifest.json')), true))"
    ],
    { cwd: process.cwd(), encoding: 'utf8' }
  );
  expect(plan).toContain('[dry-run]');

  const readiness = JSON.parse(fs.readFileSync('install/readiness.json', 'utf8'));
  expect(readiness.verdict).toBe('ready');
  for (const check of readiness.checks) {
    expect(['pass', 'skip']).toContain(check.status);
  }
});
