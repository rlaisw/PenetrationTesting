import { Router } from 'express';
import { AppError } from '@pt/contracts';
import { ScopeRepo } from '@pt/store';
import type { GatewayConfig } from '../config.js';
import { requireUser } from '../auth/middleware.js';
import { auditRead } from '../audit.js';
import type { Revocation } from '../auth/revocation.js';
import { submitScope, type SubmitScopeInput } from '../scopes/service.js';

export function scopesRouter(opts: {
  config: GatewayConfig;
  revocation: Revocation;
}): Router {
  const router = Router();
  const require = requireUser({ dataRoot: opts.config.dataRoot, revocation: opts.revocation });

  router.post('/', require, (req, res, next) => {
    try {
      const session = req.session!;
      const result = submitScope({
        dataRoot: opts.config.dataRoot,
        slug: session.slug,
        subject: session.subject,
        input: req.body as SubmitScopeInput,
        approvalKey: opts.config.approvalKey,
        correlationId: req.correlationId
      });
      res.status(201).json(result);
    } catch (error) {
      next(new AppError(400, 'invalid_payload', (error as Error).message));
    }
  });

  router.get('/current', require, (req, res, next) => {
    auditRead({
      dataRoot: opts.config.dataRoot,
      slug: req.session!.slug,
      actor: req.session!.subject,
      action: 'scope.read',
      correlationId: req.correlationId
    });
    const scope = new ScopeRepo(opts.config.dataRoot).current(req.session!.slug);
    if (!scope) return next(new AppError(404, 'not_found', 'No scope submitted yet'));
    res.json(scope);
  });

  router.get('/:id/versions', require, (req, res) => {
    auditRead({
      dataRoot: opts.config.dataRoot,
      slug: req.session!.slug,
      actor: req.session!.subject,
      action: 'scope.read',
      correlationId: req.correlationId
    });
    const versions = new ScopeRepo(opts.config.dataRoot)
      .list<{ version: number }>(req.session!.slug)
      .sort((a, b) => a.version - b.version);
    res.json({ versions });
  });

  return router;
}
