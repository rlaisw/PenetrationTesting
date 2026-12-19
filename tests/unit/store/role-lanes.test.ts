import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { appendAudit, ensureWorkspace, listAudit, listHints, writeHint } from '@pt/store';
import { tempRoot } from '../../fixtures/harness.js';
import { makeHint, slug } from '../../fixtures/orchestrator.js';

const hash = 'a'.repeat(64);

describe('role write lanes', () => {
  it('keeps SOP guidance, recon and scan hints in their own lanes', () => {
    const root = tempRoot();
    ensureWorkspace(root, slug);
    writeHint(root, makeHint('sop', 'cybermes', hash));
    writeHint(root, makeHint('recon', 'strix-recon', hash));
    writeHint(root, makeHint('scan', 'strix-scan', hash));
    expect(listHints(root, slug, 'sop')).toHaveLength(1);
    expect(listHints(root, slug, 'recon')).toHaveLength(1);
    expect(listHints(root, slug, 'scan')).toHaveLength(1);
    expect(listHints(root, slug, 'sop')[0].source_package).toBe('cybermes');
  });

  it('records role decisions in append order with stable reasons', () => {
    const root = tempRoot();
    ensureWorkspace(root, slug);
    const base = {
      correlation_id: randomUUID(),
      timestamp: new Date().toISOString(),
      slug,
      actor: 'tester',
      phase: null,
      input_hash: null
    };
    appendAudit(root, slug, { ...base, action: 'phase.start:verify', decision: 'allow', reason: '' });
    appendAudit(root, slug, { ...base, action: 'phase.fail:verify', decision: 'deny', reason: 'auth_failed' });
    appendAudit(root, slug, { ...base, action: 'sop.degraded', decision: 'deny', reason: 'guidance_unavailable' });
    const entries = listAudit(root, slug).map((entry) => `${entry.action}:${entry.reason}`);
    expect(entries).toEqual([
      'phase.start:verify:',
      'phase.fail:verify:auth_failed',
      'sop.degraded:guidance_unavailable'
    ]);
  });
});
