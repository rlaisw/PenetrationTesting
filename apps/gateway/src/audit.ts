import { newId } from '@pt/contracts';
import { appendAudit } from '@pt/store';

export function auditRead(opts: {
  dataRoot: string;
  slug: string;
  actor: string;
  action: string;
  correlationId?: string;
}): void {
  appendAudit(opts.dataRoot, opts.slug, {
    correlation_id: opts.correlationId ?? newId(),
    timestamp: new Date().toISOString(),
    slug: opts.slug,
    actor: opts.actor,
    action: opts.action,
    phase: null,
    input_hash: null,
    decision: 'allow',
    reason: ''
  });
}

export function auditDeny(opts: {
  dataRoot: string;
  slug: string;
  actor: string;
  action: string;
  reason: string;
  correlationId?: string;
}): void {
  appendAudit(opts.dataRoot, opts.slug, {
    correlation_id: opts.correlationId ?? newId(),
    timestamp: new Date().toISOString(),
    slug: opts.slug,
    actor: opts.actor,
    action: opts.action,
    phase: null,
    input_hash: null,
    decision: 'deny',
    reason: opts.reason
  });
}
