import { AppError, newId, type Approval, type PhaseRun, type Scope } from '@pt/contracts';
import { approvalGate, phaseGate } from '@pt/guardrails';
import { appendAudit, ApprovalRepo, PhaseRepo, ScopeRepo } from '@pt/store';
import type { OrchestratorConfig } from '../config.js';

export type GateReq = { slug?: string; actor?: string; correlationId?: string };

export function deny(
  config: OrchestratorConfig,
  req: GateReq,
  phase: PhaseRun['phase'],
  reason: string,
  status: number,
  code: 'forbidden' | 'phase_conflict' | 'stale_scope' | 'approval_required' | 'rate_limited'
): never {
  try {
    appendAudit(config.dataRoot, req.slug ?? '_system', {
      correlation_id: req.correlationId ?? newId(),
      timestamp: new Date().toISOString(),
      slug: req.slug ?? '_system',
      actor: req.actor ?? 'system',
      action: `phase.deny:${phase}`,
      phase,
      input_hash: null,
      decision: 'deny',
      reason
    });
  } catch {
    throw new AppError(503, 'audit_unavailable', 'Audit log is unavailable');
  }
  throw new AppError(status, code, reason);
}

export function gates(
  config: OrchestratorConfig,
  req: GateReq,
  slug: string,
  scopeHash: string,
  phase: PhaseRun['phase']
): Scope {
  const scope = new ScopeRepo(config.dataRoot).current<Scope>(slug);
  if (!scope) throw new AppError(404, 'not_found', 'No approved scope');
  if (scope.scope_hash !== scopeHash) {
    deny(config, req, phase, 'stale_scope', 409, 'stale_scope');
  }
  const approvals = new ApprovalRepo(config.dataRoot).list<Approval>(slug);
  const approval =
    approvals.find((item) => item.action === phase && item.scope_hash === scopeHash) ?? null;
  const approvalDecision = approvalGate(approval, {
    scopeHash,
    action: phase === 'verify' ? 'verify' : phase,
    signingKey: config.approvalKey
  });
  if (!approvalDecision.allow) {
    const stale = approvalDecision.reason === 'stale_scope';
    deny(
      config,
      req,
      phase,
      approvalDecision.reason,
      stale ? 409 : 428,
      stale ? 'stale_scope' : 'approval_required'
    );
  }
  const runs = new PhaseRepo(config.dataRoot).list<PhaseRun>(slug);
  const phaseDecision = phaseGate(runs, { phase, scopeHash });
  if (!phaseDecision.allow) {
    deny(config, req, phase, phaseDecision.reason, 409, 'phase_conflict');
  }
  return scope;
}
