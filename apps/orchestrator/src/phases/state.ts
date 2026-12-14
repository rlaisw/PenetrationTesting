import type { PhaseRun } from '@pt/contracts';
import { randomUUID } from 'node:crypto';

export function newRun(slug: string, scopeHash: string, phase: PhaseRun['phase']): PhaseRun {
  return {
    phase_run_id: randomUUID(),
    slug,
    scope_hash: scopeHash,
    phase,
    status: 'running',
    started_at: new Date().toISOString(),
    finished_at: null,
    output_hash: null,
    error: null
  };
}

export function completeRun(run: PhaseRun, outputHash: string): PhaseRun {
  return { ...run, status: 'completed', finished_at: new Date().toISOString(), output_hash: outputHash };
}

export function failRun(run: PhaseRun, code: string, message: string): PhaseRun {
  return {
    ...run,
    status: 'failed',
    finished_at: new Date().toISOString(),
    error: { code, message }
  };
}

export function latestCompleted(
  runs: PhaseRun[],
  phase: PhaseRun['phase'],
  scopeHash: string
): PhaseRun | null {
  return (
    runs
      .filter((run) => run.phase === phase && run.status === 'completed' && run.scope_hash === scopeHash)
      .sort((a, b) => Date.parse(b.finished_at ?? '') - Date.parse(a.finished_at ?? ''))[0] ?? null
  );
}
