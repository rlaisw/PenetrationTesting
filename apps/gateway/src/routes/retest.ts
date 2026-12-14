import { Router } from 'express';
import { AppError, newId, sha256, signAssertion } from '@pt/contracts';
import { appendAudit, ApprovalRepo, ScopeRepo } from '@pt/store';
import type { Scope } from '@pt/contracts';
import type { GatewayConfig } from '../config.js';
import { requireUser } from '../auth/middleware.js';
import type { Revocation } from '../auth/revocation.js';
import { mintApproval } from '../approvals/service.js';

export function retestRouter(opts: { config: GatewayConfig; revocation: Revocation }): Router {
  const router = Router();
  const require = requireUser({ dataRoot: opts.config.dataRoot, revocation: opts.revocation });

  router.post('/:id/retest', require, async (req, res, next) => {
    const session = req.session!;
    const scope = new ScopeRepo(opts.config.dataRoot).current<Scope>(session.slug);
    if (!scope) return next(new AppError(404, 'not_found', 'No approved scope'));
    const correlationId = req.correlationId ?? newId();
    const approval = mintApproval({
      slug: session.slug,
      scopeHash: scope.scope_hash,
      action: 'retest',
      approver: session.subject,
      key: opts.config.approvalKey,
      ttlMs: 60 * 60 * 1000
    });
    new ApprovalRepo(opts.config.dataRoot).save(
      session.slug,
      approval as unknown as Record<string, unknown>
    );
    appendAudit(opts.config.dataRoot, session.slug, {
      correlation_id: correlationId,
      timestamp: new Date().toISOString(),
      slug: session.slug,
      actor: session.subject,
      action: 'retest.request',
      phase: 'retest',
      input_hash: null,
      decision: 'allow',
      reason: ''
    });
    const path = `/reports/${req.params.id}/retest`;
    const assertion = signAssertion(opts.config.internalKey, {
      slug: session.slug,
      subject: session.subject,
      correlation_id: correlationId,
      method: 'POST',
      path,
      body_sha256: sha256({ scope_hash: scope.scope_hash }),
      exp: Math.floor(Date.now() / 1000) + 60
    });
    try {
      const response = await fetch(`${opts.config.orchestratorUrl}${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-pt-assertion': JSON.stringify(assertion),
          'x-correlation-id': correlationId
        },
        body: JSON.stringify({ scope_hash: scope.scope_hash })
      });
      res.status(response.status).type('application/json').send(await response.text());
    } catch {
      next(new AppError(502, 'assessment_failed', 'Assessment service is unreachable'));
    }
  });

  return router;
}
