import { describe, expect, it } from 'vitest';
import { approvalGate } from '@pt/guardrails';
import { mintApproval } from '../../../apps/gateway/src/approvals/service.js';

const slug = 'u-0123456789abcdef';
const hash = 'a'.repeat(64);
const key = 'test-approval-key';

describe('approval gate', () => {
  it('passes a valid approval', () => {
    const approval = mintApproval({ slug, scopeHash: hash, action: 'recon', approver: 'alice', key });
    expect(approvalGate(approval, { scopeHash: hash, action: 'recon', signingKey: key })).toEqual({
      allow: true
    });
  });

  it('denies a missing approval', () => {
    expect(approvalGate(null, { scopeHash: hash, action: 'recon', signingKey: key })).toEqual({
      allow: false,
      reason: 'approval_required'
    });
  });

  it('denies an expired approval', () => {
    const approval = mintApproval({
      slug,
      scopeHash: hash,
      action: 'recon',
      approver: 'alice',
      key,
      ttlMs: -1000
    });
    expect(approvalGate(approval, { scopeHash: hash, action: 'recon', signingKey: key })).toEqual({
      allow: false,
      reason: 'approval_expired'
    });
  });

  it('denies a scope hash mismatch and wrong action', () => {
    const approval = mintApproval({ slug, scopeHash: hash, action: 'recon', approver: 'alice', key });
    expect(approvalGate(approval, { scopeHash: 'b'.repeat(64), action: 'recon', signingKey: key })).toEqual({
      allow: false,
      reason: 'stale_scope'
    });
    expect(approvalGate(approval, { scopeHash: hash, action: 'scan', signingKey: key })).toEqual({
      allow: false,
      reason: 'approval_action_mismatch'
    });
  });

  it('denies a tampered signature', () => {
    const approval = mintApproval({ slug, scopeHash: hash, action: 'recon', approver: 'alice', key });
    const tampered = { ...approval, approver: 'mallory' };
    expect(approvalGate(tampered, { scopeHash: hash, action: 'recon', signingKey: key })).toEqual({
      allow: false,
      reason: 'approval_signature_invalid'
    });
  });
});
