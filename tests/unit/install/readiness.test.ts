import { describe, expect, it } from 'vitest';
import { buildReadiness, requireReady, type ReadinessCheck } from '@pt/install';

const pass: ReadinessCheck = {
  component: 'artex',
  check: 'reachability',
  status: 'pass',
  detail: 'ok'
};

describe('readiness', () => {
  it('is ready when every check passes or skips', () => {
    const report = buildReadiness([pass, { ...pass, component: 'egress', status: 'skip' }]);
    expect(report.verdict).toBe('ready');
    expect(() => requireReady(report)).not.toThrow();
  });

  it('blocks with reasons when a check fails', () => {
    const report = buildReadiness([
      pass,
      { component: 'strix', check: 'version', status: 'fail', detail: 'wrong version' }
    ]);
    expect(report.verdict).toBe('blocked');
    expect(report.blocking_reasons?.[0]).toContain('strix.version');
    expect(() => requireReady(report)).toThrow(/blocked/);
  });
});
