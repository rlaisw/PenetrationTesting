import { describe, expect, it } from 'vitest';
import type { PhaseRun } from '@pt/contracts';
import { phaseGate } from '@pt/guardrails';

const hash = 'a'.repeat(64);
const run = (phase: PhaseRun['phase'], status: PhaseRun['status'], scope_hash = hash): PhaseRun => ({
  phase_run_id: `${phase}-${status}`,
  slug: 'u-0123456789abcdef',
  scope_hash,
  phase,
  status,
  started_at: new Date().toISOString(),
  finished_at: status === 'running' ? null : new Date().toISOString(),
  output_hash: null,
  error: null
});

describe('phase gate', () => {
  it('allows recon first', () => {
    expect(phaseGate([], { phase: 'recon', scopeHash: hash })).toEqual({ allow: true });
  });

  it('denies scan before recon', () => {
    expect(phaseGate([], { phase: 'scan', scopeHash: hash }).allow).toBe(false);
  });

  it('allows scan after completed recon on the same hash', () => {
    expect(phaseGate([run('recon', 'completed')], { phase: 'scan', scopeHash: hash })).toEqual({
      allow: true
    });
  });

  it('denies scan on a stale hash or failed/ongoing recon', () => {
    expect(
      phaseGate([run('recon', 'completed')], { phase: 'scan', scopeHash: 'b'.repeat(64) }).allow
    ).toBe(false);
    expect(phaseGate([run('recon', 'failed')], { phase: 'scan', scopeHash: hash }).allow).toBe(false);
    expect(phaseGate([run('recon', 'running')], { phase: 'scan', scopeHash: hash }).allow).toBe(false);
  });

  it('denies verify without a completed scan', () => {
    expect(phaseGate([run('recon', 'completed')], { phase: 'verify', scopeHash: hash }).allow).toBe(
      false
    );
  });
});
