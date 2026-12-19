import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

function manifests(): string[] {
  const data = path.resolve('data');
  if (!fs.existsSync(data)) return [];
  return fs
    .readdirSync(data)
    .flatMap((slug) => {
      const reports = path.join(data, slug, 'reports');
      if (!fs.existsSync(reports)) return [];
      return fs.readdirSync(reports).map((name) => path.join(reports, name, 'manifest.json'));
    })
    .filter((file) => fs.existsSync(file));
}

test('a degraded scanner is visible and never blocks verified-only output', () => {
  test.skip(process.env.LIVE_PACKAGES !== '1', 'set LIVE_PACKAGES=1 after a live dual-scan run');
  const entries = manifests();
  expect(entries.length).toBeGreaterThan(0);
  for (const file of entries) {
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    const statuses = Object.values(manifest.scanners ?? {}).map((item) => (item as { status: string }).status);
    if (statuses.includes('failed')) {
      const summary = fs.readFileSync(path.join(path.dirname(file), 'SUMMARY.md'), 'utf8');
      expect(summary).toContain('Scanner coverage');
      expect(summary).not.toContain('cannot-confirm');
    }
  }
});
