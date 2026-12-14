import { hmac, newId, type Approval } from '@pt/contracts';
import { approvalPayload } from '@pt/guardrails';

export function mintApproval(opts: {
  slug: string;
  scopeHash: string;
  action: Approval['action'];
  approver: string;
  key: string;
  now?: Date;
  ttlMs?: number;
}): Approval {
  const issued = opts.now ?? new Date();
  const ttl = opts.ttlMs ?? 24 * 60 * 60 * 1000;
  const base = {
    approval_id: newId(),
    slug: opts.slug,
    scope_hash: opts.scopeHash,
    action: opts.action,
    approver: opts.approver,
    issued_at: issued.toISOString(),
    expires_at: new Date(issued.getTime() + ttl).toISOString()
  };
  return { ...base, signature: hmac(opts.key, approvalPayload(base as Approval)) };
}
