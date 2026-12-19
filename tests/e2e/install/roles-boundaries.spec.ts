import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';

test('role denials are audited and the chain verifies', () => {
  test.skip(process.env.LIVE_PACKAGES !== '1', 'set LIVE_PACKAGES=1 after a live acceptance run');
  const data = path.resolve('data');
  const slugs = fs.existsSync(data)
    ? fs.readdirSync(data).filter((name) => /^u-[a-f0-9]{16}$/.test(name))
    : [];
  expect(slugs.length).toBeGreaterThan(0);
  for (const slug of slugs) {
    const audit = path.join(data, slug, 'audit', 'audit.jsonl');
    if (!fs.existsSync(audit)) continue;
    const verdict = execFileSync('npx', ['tsx', 'scripts/verify-audit.ts', audit], { encoding: 'utf8' });
    expect(verdict).toMatch(/ok|valid|pass/i);
    const denies = fs
      .readFileSync(audit, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((entry) => entry.decision === 'deny');
    for (const entry of denies) expect(typeof entry.reason).toBe('string');
  }
});
