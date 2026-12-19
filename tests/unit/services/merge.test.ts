import { describe, expect, it } from 'vitest';
import { mergeCandidates } from '@pt/services';
import type { Hint } from '@pt/contracts';
import { makeHint } from '../../fixtures/orchestrator.js';

const hash = 'a'.repeat(64);
const candidate = (source: Hint['source_package'], overrides: Partial<Hint> = {}): Hint => ({
  ...makeHint('scan', source as never, hash),
  lane: source === 'artex-scan' ? 'scan-artex' : 'scan',
  ...overrides
});

describe('candidate merge', () => {
  it('collapses identical candidates and unions sources', () => {
    const strix = candidate('strix-scan', { title: 'SQL injection', weakness_class: 'CWE-89' });
    const artex = candidate('artex-scan', { title: 'SQLi login', weakness_class: 'CWE-89' });
    const { merged } = mergeCandidates([strix, artex]);
    expect(merged).toHaveLength(1);
    expect(merged[0].sources?.sort()).toEqual(['artex-scan', 'strix-scan']);
  });

  it('keeps different weakness classes separate', () => {
    const sql = candidate('strix-scan', { title: 'SQL injection', weakness_class: 'CWE-89' });
    const xss = candidate('strix-scan', { title: 'XSS', weakness_class: 'CWE-79' });
    expect(mergeCandidates([sql, xss]).merged).toHaveLength(2);
  });

  it('falls back to a normalized title when the class is missing', () => {
    const a = candidate('strix-scan', { title: 'Broken Access Control!' });
    const b = candidate('artex-scan', { title: 'broken access control' });
    expect(mergeCandidates([a, b]).merged).toHaveLength(1);
  });

  it('orders ARTEX candidates first and is deterministic', () => {
    const a = candidate('strix-scan', { title: 'strix only', weakness_class: 'CWE-1' });
    const b = candidate('artex-scan', { title: 'artex only', weakness_class: 'CWE-2' });
    const first = mergeCandidates([a, b]).merged.map((hint) => hint.source_package);
    const second = mergeCandidates([b, a]).merged.map((hint) => hint.source_package);
    expect(first).toEqual(second);
  });

  it('caps the merged list and reports the overflow', () => {
    const hints = ['a', 'b', 'c'].map((suffix) =>
      candidate('strix-scan', { title: `issue ${suffix}`, weakness_class: `CWE-${suffix}` })
    );
    const result = mergeCandidates(hints, 2);
    expect(result.merged).toHaveLength(2);
    expect(result.capped).toBe(1);
  });

  it('does not treat same endpoint with different titles and no class as one', () => {
    const a = candidate('strix-scan', { title: 'alpha', weakness_class: '' });
    const b = candidate('strix-scan', { title: 'beta', weakness_class: '' });
    expect(mergeCandidates([a, b]).merged).toHaveLength(2);
  });
});
