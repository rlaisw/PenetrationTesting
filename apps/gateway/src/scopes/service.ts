import { newId, sha256, validate, type Approval, type Scope } from '@pt/contracts';
import { normalizeTarget } from '@pt/guardrails';
import { appendAudit, ApprovalRepo, ScopeRepo } from '@pt/store';
import { mintApproval } from '../approvals/service.js';

export type SubmitScopeInput = {
  targets: string[];
  exclusions?: string[];
  assessment_types: Scope['assessment_types'];
  allowed_phases: Scope['allowed_phases'];
  window: Scope['window'];
};

export type SubmitScopeResult = {
  scope: Scope;
  approvals: Approval[];
  correlation_id: string;
};

export function submitScope(opts: {
  dataRoot: string;
  slug: string;
  subject: string;
  input: SubmitScopeInput;
  approvalKey: string;
  now?: Date;
  correlationId?: string;
}): SubmitScopeResult {
  const now = opts.now ?? new Date();
  const correlationId = opts.correlationId ?? newId();
  const repo = new ScopeRepo(opts.dataRoot);
  const current = repo.current<Scope>(opts.slug);
  let targets: string[];
  let exclusions: string[];
  try {
    targets = [...new Set((opts.input.targets ?? []).map(normalizeTarget))];
    if (targets.some((target) => target.startsWith('*.'))) {
      throw new Error('wildcard targets are not supported for egress enforcement');
    }
    exclusions = [...new Set((opts.input.exclusions ?? []).map(normalizeTarget))];
    if (targets.length === 0) throw new Error('scope needs at least one target');
  } catch (error) {
    appendAudit(opts.dataRoot, opts.slug, {
      correlation_id: correlationId,
      timestamp: now.toISOString(),
      slug: opts.slug,
      actor: opts.subject,
      action: 'scope.submit',
      phase: null,
      input_hash: sha256(opts.input),
      decision: 'deny',
      reason: 'invalid_payload'
    });
    throw error;
  }
  const base = {
    scope_id: newId(),
    version: (current?.version ?? 0) + 1,
    slug: opts.slug,
    targets,
    exclusions,
    assessment_types: opts.input.assessment_types,
    allowed_phases: opts.input.allowed_phases,
    window: opts.input.window,
    created_by: opts.subject,
    created_at: now.toISOString()
  };
  const scope = { ...base, scope_hash: sha256(base) } as Scope;
  const valid = validate('scope', scope);
  if (!valid.ok) {
    appendAudit(opts.dataRoot, opts.slug, {
      correlation_id: correlationId,
      timestamp: now.toISOString(),
      slug: opts.slug,
      actor: opts.subject,
      action: 'scope.submit',
      phase: null,
      input_hash: sha256(opts.input),
      decision: 'deny',
      reason: 'invalid_payload'
    });
    throw new Error(`invalid scope: ${valid.errors[0]?.field}`);
  }

  const actions = [...new Set([...scope.allowed_phases, 'verify' as const])];
  const approvals = actions.map((action) =>
    mintApproval({
      slug: opts.slug,
      scopeHash: scope.scope_hash,
      action,
      approver: opts.subject,
      key: opts.approvalKey,
      now
    })
  );

  appendAudit(opts.dataRoot, opts.slug, {
    correlation_id: correlationId,
    timestamp: now.toISOString(),
    slug: opts.slug,
    actor: opts.subject,
    action: 'scope.submit',
    phase: null,
    input_hash: sha256(opts.input),
    decision: 'allow',
    reason: ''
  });

  repo.save(opts.slug, scope as unknown as Record<string, unknown>);
  const approvalsRepo = new ApprovalRepo(opts.dataRoot);
  for (const approval of approvals) {
    approvalsRepo.save(opts.slug, approval as unknown as Record<string, unknown>);
  }
  return { scope, approvals, correlation_id: correlationId };
}
