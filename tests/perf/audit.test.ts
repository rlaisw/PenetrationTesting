import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { newId } from '@pt/contracts';
import { appendAudit, ensureWorkspace } from '@pt/store';
import { tempRoot } from '../fixtures/harness.js';

const slug = 'u-0123456789abcdef';

describe('audit performance', () => {
  it('appends 200 entries under 15 seconds and verifies', () => {
    const root = tempRoot();
    ensureWorkspace(root, slug);
    const start = performance.now();
    for (let index = 0; index < 200; index += 1) {
      appendAudit(root, slug, {
        correlation_id: newId(),
        timestamp: new Date().toISOString(),
        slug,
        actor: 'perf',
        action: 'perf.write',
        phase: null,
        input_hash: null,
        decision: 'allow',
        reason: ''
      });
    }
    expect(performance.now() - start).toBeLessThan(15000);
    const file = path.join(root, slug, 'audit', 'audit.jsonl');
    expect(fs.readFileSync(file, 'utf8').trim().split('\n')).toHaveLength(200);
  });
});
