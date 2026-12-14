import type { PhaseRun } from '@pt/contracts';
import type { Decision } from './scope.js';

const REQUIRED: Record<PhaseRun['phase'], PhaseRun['phase'] | null> = {
  recon: null,
  scan: 'recon',
  verify: 'scan'
};

export function phaseGate(
  runs: PhaseRun[],
  opts: { phase: PhaseRun['phase']; scopeHash: string }
): Decision {
  const required = REQUIRED[opts.phase];
  if (!required) return { allow: true };
  const prior = runs.find(
    (run) =>
      run.phase === required && run.status === 'completed' && run.scope_hash === opts.scopeHash
  );
  return prior
    ? { allow: true }
    : { allow: false, reason: `phase_order:${opts.phase}_requires_${required}` };
}
