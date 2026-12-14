import type { Approval } from '@pt/contracts';
import { verifyHmac } from '@pt/contracts';
import type { Decision } from './scope.js';

export function approvalPayload(approval: Approval): Omit<Approval, 'signature'> {
  const { signature: _signature, ...rest } = approval;
  return rest;
}

export function approvalGate(
  approval: Approval | null,
  opts: { scopeHash: string; action: Approval['action']; signingKey: string; now?: Date }
): Decision {
  if (!approval) return { allow: false, reason: 'approval_required' };
  if (!verifyHmac(opts.signingKey, approvalPayload(approval), approval.signature)) {
    return { allow: false, reason: 'approval_signature_invalid' };
  }
  if (approval.action !== opts.action) return { allow: false, reason: 'approval_action_mismatch' };
  if (approval.scope_hash !== opts.scopeHash) return { allow: false, reason: 'stale_scope' };
  const now = (opts.now ?? new Date()).getTime();
  if (Date.parse(approval.expires_at) <= now) return { allow: false, reason: 'approval_expired' };
  return { allow: true };
}
