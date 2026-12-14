import { Router } from 'express';
import { AppError, newId, sha256, signAssertion } from '@pt/contracts';
import { findRunOwner, PhaseRepo } from '@pt/store';
import type { GatewayConfig } from '../config.js';
import { requireUser } from '../auth/middleware.js';
import { auditDeny, auditRead } from '../audit.js';
import type { Revocation } from '../auth/revocation.js';

async function forward(
  config: GatewayConfig,
  path: string,
  session: { slug: string; subject: string },
  correlationId: string,
  body: unknown
): Promise<{ status: number; text: string; contentType: string }> {
  const assertion = signAssertion(config.internalKey, {
    slug: session.slug,
    subject: session.subject,
    correlation_id: correlationId,
    method: 'POST',
    path,
    body_sha256: sha256(body ?? {}),
    exp: Math.floor(Date.now() / 1000) + 60
  });
  try {
    const response = await fetch(`${config.orchestratorUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-pt-assertion': JSON.stringify(assertion),
        'x-correlation-id': correlationId
      },
      body: JSON.stringify(body ?? {})
    });
    return {
      status: response.status,
      text: await response.text(),
      contentType: response.headers.get('content-type') ?? 'application/json'
    };
  } catch {
    throw new AppError(502, 'assessment_failed', 'Assessment service is unreachable');
  }
}

export function runsRouter(opts: { config: GatewayConfig; revocation: Revocation }): Router {
  const router = Router();
  const require = requireUser({ dataRoot: opts.config.dataRoot, revocation: opts.revocation });

  router.post('/recon', require, async (req, res, next) => {
    try {
      const correlationId = req.correlationId ?? newId();
      const out = await forward(
        opts.config,
        '/strix/recon',
        req.session!,
        correlationId,
        req.body
      );
      res.status(out.status).type(out.contentType).send(out.text);
    } catch (error) {
      next(error);
    }
  });

  router.post('/scan', require, async (req, res, next) => {
    try {
      const correlationId = req.correlationId ?? newId();
      const out = await forward(opts.config, '/strix/scan', req.session!, correlationId, req.body);
      res.status(out.status).type(out.contentType).send(out.text);
    } catch (error) {
      next(error);
    }
  });

  router.post('/verify', require, async (req, res, next) => {
    try {
      const correlationId = req.correlationId ?? newId();
      const out = await forward(opts.config, '/artex/verify', req.session!, correlationId, req.body);
      res.status(out.status).type(out.contentType).send(out.text);
    } catch (error) {
      next(error);
    }
  });

  router.get('/', require, (req, res) => {
    auditRead({
      dataRoot: opts.config.dataRoot,
      slug: req.session!.slug,
      actor: req.session!.subject,
      action: 'run.read',
      correlationId: req.correlationId
    });
    res.json({ runs: new PhaseRepo(opts.config.dataRoot).list(req.session!.slug) });
  });

  router.get('/:id', require, (req, res, next) => {
    const session = req.session!;
    const run = new PhaseRepo(opts.config.dataRoot).get(session.slug, req.params.id);
    if (!run) {
      const owner = findRunOwner(opts.config.dataRoot, req.params.id);
      const crossUser = Boolean(owner && owner !== session.slug);
      auditDeny({
        dataRoot: opts.config.dataRoot,
        slug: session.slug,
        actor: session.subject,
        action: 'run.read',
        reason: crossUser ? 'forbidden' : 'not_found',
        correlationId: req.correlationId
      });
      return next(
        crossUser
          ? new AppError(403, 'forbidden', 'Run is not available')
          : new AppError(404, 'not_found', 'Run not found')
      );
    }
    auditRead({
      dataRoot: opts.config.dataRoot,
      slug: session.slug,
      actor: session.subject,
      action: 'run.read',
      correlationId: req.correlationId
    });
    res.json(run);
  });

  return router;
}
