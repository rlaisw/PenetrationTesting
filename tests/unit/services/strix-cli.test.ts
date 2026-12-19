import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CliStrix } from '@pt/services';

const fixture = fileURLToPath(new URL('../../fixtures/fake-strix.mjs', import.meta.url));

describe('CliStrix parser', () => {
  it('parses vulnerabilities.json into hints and fails on missing runs', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'strix-unit-'));
    const outDir = path.join(root, 'hints', 'recon');
    const adapter = new CliStrix({ command: process.execPath, prefixArgs: [fixture], cwd: root });
    const result = await adapter.recon({
      slug: 'u-0123456789abcdef',
      scopeHash: 'a'.repeat(64),
      correlationId: 'c',
      outDir,
      timeoutMs: 5000,
      targets: ['example.test']
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.hints).toHaveLength(1);

    const emptyCwd = path.join(root, 'empty-cwd');
    fs.mkdirSync(emptyCwd);
    const missing = new CliStrix({ command: '/bin/true', cwd: emptyCwd });
    const failed = await missing.recon({
      slug: 'u-0123456789abcdef',
      scopeHash: 'a'.repeat(64),
      correlationId: 'c',
      outDir: path.join(emptyCwd, 'out'),
      timeoutMs: 1000,
      targets: ['example.test']
    });
    expect(failed.ok).toBe(false);
  });
});

describe('CliStrix SARIF fallback', () => {
  it('parses findings.sarif when vulnerabilities.json is absent', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const fixture = fileURLToPath(new URL('../../fixtures/fake-strix-sarif.mjs', import.meta.url));
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'strix-sarif-'));
    const outDir = path.join(root, 'hints', 'recon');
    const { CliStrix } = await import('@pt/services');
    const adapter = new CliStrix({ command: process.execPath, prefixArgs: [fixture], cwd: root });
    const result = await adapter.recon({
      slug: 'u-0123456789abcdef',
      scopeHash: 'a'.repeat(64),
      correlationId: 'c',
      outDir,
      timeoutMs: 5000,
      targets: ['example.test']
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.hints).toHaveLength(1);
      expect(result.value.hints[0].title).toContain('fake/rule');
    }
  });
});
