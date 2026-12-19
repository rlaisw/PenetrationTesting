import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

function manifests(): { file: string; dir: string }[] {
  const data = path.resolve('data');
  if (!fs.existsSync(data)) return [];
  return fs
    .readdirSync(data)
    .flatMap((slug) => {
      const reports = path.join(data, slug, 'reports');
      if (!fs.existsSync(reports)) return [];
      return fs
        .readdirSync(reports)
        .map((name) => ({ file: path.join(reports, name, 'manifest.json'), dir: path.join(reports, name) }))
        .filter((entry) => fs.existsSync(entry.file));
    });
}

test('reports contain verified findings only and count excluded ones', () => {
  test.skip(process.env.LIVE_PACKAGES !== '1', 'set LIVE_PACKAGES=1 after a live acceptance run');
  const entries = manifests();
  expect(entries.length).toBeGreaterThan(0);
  for (const entry of entries) {
    const manifest = JSON.parse(fs.readFileSync(entry.file, 'utf8'));
    expect(typeof manifest.excluded_unverified).toBe('number');
    expect(manifest.excluded_unverified).toBeGreaterThanOrEqual(0);
    expect(typeof manifest.guidance?.available).toBe('boolean');
    const summary = fs.readFileSync(path.join(entry.dir, 'SUMMARY.md'), 'utf8');
    expect(summary).not.toContain('Retest status: cannot-confirm');
  }
});
