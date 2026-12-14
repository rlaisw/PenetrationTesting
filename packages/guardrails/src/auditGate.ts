import { AppError } from '@pt/contracts';

export function auditOrFail(write: () => void): void {
  try {
    write();
  } catch {
    throw new AppError(503, 'audit_unavailable', 'Audit log is unavailable; action not executed');
  }
}

export const reasons = {
  scopeEmpty: 'scope_empty',
  outOfScope: 'out_of_scope',
  invalidTarget: 'invalid_target',
  approvalRequired: 'approval_required',
  approvalExpired: 'approval_expired',
  approvalSignatureInvalid: 'approval_signature_invalid',
  approvalActionMismatch: 'approval_action_mismatch',
  staleScope: 'stale_scope',
  phaseOrder: 'phase_order',
  phaseConflict: 'phase_conflict',
  rateLimited: 'rate_limited',
  forbidden: 'forbidden',
  unauthenticated: 'unauthenticated'
} as const;
