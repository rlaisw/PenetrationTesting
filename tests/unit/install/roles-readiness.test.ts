import { describe, expect, it } from 'vitest';
import { buildReadiness, MANDATORY_COMPONENTS, requireReady, type ReadinessCheck } from '@pt/install';

const check = (component: ReadinessCheck['component'], status: ReadinessCheck['status']): ReadinessCheck => ({
  component,
  check: component === 'cybermes' ? 'tool-allowlist' : 'reachability',
  status,
  detail: 'test'
});

describe('role readiness', () => {
  it('blocks live mode when the mandatory ARTEX role fails', () => {
    const report = buildReadiness([check('artex', 'fail'), check('cybermes', 'pass')]);
    expect(report.verdict).toBe('blocked');
    expect(report.blocking_reasons?.[0]).toContain('artex');
    expect(() => requireReady(report)).toThrow(/live mode blocked/);
  });

  it('stays ready when only advisory Cybermes guidance fails', () => {
    const report = buildReadiness([check('artex', 'pass'), check('cybermes', 'fail'), check('strix', 'pass')]);
    expect(report.verdict).toBe('ready');
    expect(() => requireReady(report)).not.toThrow();
  });

  it('marks ARTEX as the mandatory component set', () => {
    expect([...MANDATORY_COMPONENTS]).toEqual(['artex']);
  });

  it('skipped checks do not block live mode', () => {
    const report = buildReadiness([check('artex', 'pass'), { ...check('egress', 'skip'), check: 'ruleset' }]);
    expect(report.verdict).toBe('ready');
  });

  it('names every failing component when several fail', () => {
    const report = buildReadiness([check('artex', 'fail'), check('strix', 'fail')]);
    expect(report.blocking_reasons?.length).toBe(2);
    expect(report.verdict).not.toBe('ready');
  });
});
