import { randomUUID } from 'node:crypto';

export type ReadinessCheck = {
  component: 'cybermes' | 'strix' | 'artex' | 'egress' | 'identity' | 'storage';
  check:
    | 'version'
    | 'reachability'
    | 'transport'
    | 'tool-allowlist'
    | 'lane'
    | 'token'
    | 'llm-key'
    | 'loopback'
    | 'ruleset'
    | 'verification'
    | 'capture';
  status: 'pass' | 'fail' | 'skip';
  detail: string;
};

export type ReadinessReport = {
  report_id: string;
  generated_at: string;
  verdict: 'ready' | 'blocked';
  checks: ReadinessCheck[];
  blocking_reasons?: string[];
};

export const MANDATORY_COMPONENTS = ['artex'] as const;

export type RoleName = 'cybermes' | 'strix' | 'artex';

const ADVISORY_COMPONENTS: ReadinessCheck['component'][] = ['cybermes'];

export function buildReadiness(checks: ReadinessCheck[]): ReadinessReport {
  const failures = checks.filter(
    (check) => check.status === 'fail' && !ADVISORY_COMPONENTS.includes(check.component)
  );
  return {
    report_id: randomUUID(),
    generated_at: new Date().toISOString(),
    verdict: failures.length === 0 ? 'ready' : 'blocked',
    checks,
    ...(failures.length
      ? { blocking_reasons: failures.map((check) => `${check.component}.${check.check}: ${check.detail}`) }
      : {})
  };
}

export function requireReady(report: ReadinessReport): void {
  if (report.verdict !== 'ready') {
    throw new Error(`live mode blocked: ${(report.blocking_reasons ?? []).join('; ')}`);
  }
}
