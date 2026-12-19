import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CliStrix } from '@pt/services';

const fixture = fileURLToPath(new URL('../../fixtures/fake-strix.mjs', import.meta.url));

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'strix-'));
  const outDir = path.join(root, 'hints', 'recon');
  return { root, outDir };
}

const baseCtx = (root: string, outDir: string) => ({
  slug: 'u-0123456789abcdef',
  scopeHash: 'a'.repeat(64),
  correlationId: 'c1',
  outDir,
  timeoutMs: 10_000
});

describe('CliStrix', () => {
  it('maps a fake CLI run into recon hints and an assets manifest', async () => {
    const { root, outDir } = setup();
    const adapter = new CliStrix({
      command: process.execPath,
      prefixArgs: [fixture],
      cwd: root
    });
    const result = await adapter.recon({ ...baseCtx(root, outDir), targets: ['example.test'] });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.hints[0].target).toBe('example.test');
      expect(result.value.hints[0].source_package).toBe('strix-recon');
      expect(fs.existsSync(result.value.assetsManifestPath)).toBe(true);
    }
  });

  it('uses the recon assets manifest for scan targets', async () => {
    const { root, outDir } = setup();
    const adapter = new CliStrix({ command: process.execPath, prefixArgs: [fixture], cwd: root });
    const recon = await adapter.recon({ ...baseCtx(root, outDir), targets: ['example.test'] });
    expect(recon.ok).toBe(true);
    if (!recon.ok) return;
    const scan = await adapter.scan({
      ...baseCtx(root, path.join(root, 'hints', 'scan')),
      assetsManifestPath: recon.value.assetsManifestPath
    });
    expect(scan.ok).toBe(true);
    if (scan.ok) expect(scan.value.hints[0].source_package).toBe('strix-scan');
  });

  it('fails closed on a bad CLI exit', async () => {
    const { root, outDir } = setup();
    const adapter = new CliStrix({ command: '/bin/false', cwd: root });
    const result = await adapter.recon({ ...baseCtx(root, outDir), targets: ['example.test'] });
    expect(result.ok).toBe(false);
  });
});
