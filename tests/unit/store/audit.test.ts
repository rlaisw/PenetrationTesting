import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { newId } from '@pt/contracts';
import { appendAudit, auditFilePath, ensureWorkspace, verifyWorkspaceAudit } from '@pt/store';
import { tempRoot } from '../../fixtures/harness.js';

const slug = 'u-0123456789abcdef';

const entry = () => ({
  correlation_id: newId(),
  timestamp: new Date().toISOString(),
  slug,
  actor: 'alice@example.test',
  action: 'scope.submit',
  phase: null,
  input_hash: null,
  decision: 'allow' as const,
  reason: ''
});

describe('audit chain', () => {
  it('appends contiguous chained entries', () => {
    const root = tempRoot();
    ensureWorkspace(root, slug);
    const first = appendAudit(root, slug, entry());
    const second = appendAudit(root, slug, entry());
    expect(first.seq).toBe(1);
    expect(second.seq).toBe(2);
    expect(second.prev_hash).toBe(first.entry_hash);
    expect(verifyWorkspaceAudit(root, slug).ok).toBe(true);
  });

  it('detects a tampered entry', () => {
    const root = tempRoot();
    ensureWorkspace(root, slug);
    appendAudit(root, slug, entry());
    const file = auditFilePath(root, slug);
    const tampered = fs.readFileSync(file, 'utf8').replace('scope.submit', 'scope.steal');
    fs.writeFileSync(file, tampered);
    const check = verifyWorkspaceAudit(root, slug);
    expect(check.ok).toBe(false);
    expect(check.errors.length).toBeGreaterThan(0);
  });

  it('fails when the audit sink is unwritable', () => {
    const root = tempRoot();
    const readOnly = path.join(root, 'ro');
    fs.mkdirSync(readOnly, { mode: 0o500 });
    expect(() => appendAudit(path.join(readOnly, 'data'), slug, entry())).toThrow();
  });

  it(
    'serializes appends across processes into one chain',
    async () => {
      const root = tempRoot();
      const script = fileURLToPath(new URL('../../fixtures/audit-writer.ts', import.meta.url));
      const runner = path.resolve('node_modules/.bin/tsx');
      const run = () =>
        new Promise<number>((resolve, reject) => {
          const child = spawn(runner, [script, root, slug, '40'], {
            cwd: path.resolve('.'),
            stdio: 'inherit'
          });
          child.on('exit', (code) => resolve(code ?? 1));
          child.on('error', reject);
        });
      const codes = await Promise.all([run(), run()]);
      expect(codes).toEqual([0, 0]);
      const check = verifyWorkspaceAudit(root, slug);
      expect(check.ok).toBe(true);
      expect(check.entries).toBe(80);
    },
    30_000
  );
});
