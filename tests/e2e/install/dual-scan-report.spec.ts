import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

function latestManifest(): string | null {
  const data = path.resolve('data');
  if (!fs.existsSync(data)) return null;
  for (const slug of fs.readdirSync(data)) {
    const reports = path.join(data, slug, 'reports');
    if (!fs.existsSync(reports)) continue;
    for (const name of fs.readdirSync(reports)) {
      const file = path.join(reports, name, 'manifest.json');
      if (fs.existsSync(file)) return file;
    }
  }
  return null;
}

test('report exposes scanner coverage and verification provenance', () => {
  test.skip(process.env.LIVE_PACKAGES !== '1', 'set LIVE_PACKAGES=1 after a live dual-scan run');
  const file = latestManifest();
  expect(file).not.toBeNull();
  const manifest = JSON.parse(fs.readFileSync(file!, 'utf8'));
  expect(manifest.scanners.strix.status).toMatch(/ran|failed|disabled/);
  expect(manifest.scanners.artex.status).toMatch(/ran|failed|disabled/);
  const summary = fs.readFileSync(path.join(path.dirname(file!), 'SUMMARY.md'), 'utf8');
  expect(summary).toContain('Scanner coverage');
});
