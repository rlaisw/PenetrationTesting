import type { RequestHandler } from 'express';
import { AppError, newId } from '@pt/contracts';
import { appendAudit, ensureWorkspace } from '@pt/store';
import { auditOrFail, reasons } from '@pt/guardrails';
import { deriveSlug } from './slug.js';
import { isRevoked, type Revocation } from './revocation.js';

export function requireUser(opts: {
  dataRoot: string;
  revocation: Revocation;
}): RequestHandler {
  return (req, _res, next) => {
    const session = req.session;
    if (!session) {
      try {
        appendAudit(opts.dataRoot, '_system', {
          correlation_id: req.correlationId ?? newId(),
          timestamp: new Date().toISOString(),
          slug: '_system',
          actor: 'anonymous',
          action: 'auth.deny',
          phase: null,
          input_hash: null,
          decision: 'deny',
          reason: reasons.unauthenticated
        });
      } catch {
        // Login denials must still return 401; audit outage is surfaced on authenticated routes.
      }
      return next(new AppError(401, 'unauthenticated', 'Login required'));
    }
    if (
      deriveSlug(session.tenantId, session.subject) !== session.slug ||
      isRevoked(opts.revocation, session.subject, session.slug)
    ) {
      try {
        auditOrFail(() =>
          appendAudit(opts.dataRoot, '_system', {
            correlation_id: req.correlationId ?? newId(),
            timestamp: new Date().toISOString(),
            slug: '_system',
            actor: session.subject,
            action: 'auth.deny',
            phase: null,
            input_hash: null,
            decision: 'deny',
            reason: isRevoked(opts.revocation, session.subject, session.slug)
              ? reasons.forbidden
              : 'identity_mismatch'
          })
        );
      } catch (error) {
        return next(error);
      }
      return next(new AppError(403, 'forbidden', 'Access revoked or invalid identity'));
    }
    ensureWorkspace(opts.dataRoot, session.slug);
    next();
  };
}
