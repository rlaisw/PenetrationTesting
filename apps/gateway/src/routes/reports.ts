import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { AppError, newId, sha256, signAssertion, type ReportManifest } from '@pt/contracts';
import { findReportDir, findReportOwner, verifyReport, workspaceDir } from '@pt/store';
import type { GatewayConfig } from '../config.js';
import { requireUser } from '../auth/middleware.js';
import type { Revocation } from '../auth/revocation.js';
import { auditDeny, auditRead } from '../audit.js';

function reportDirs(config: GatewayConfig, slug: string): string[] {
  const dir = path.join(workspaceDir(config.dataRoot, slug), 'reports');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .map((name) => path.join(dir, name))
    .filter((full) => fs.existsSync(path.join(full, 'manifest.json')));
}

export function reportsRouter(opts: { config: GatewayConfig; revocation: Revocation }): Router {
  const router = Router();
  const require = requireUser({ dataRoot: opts.config.dataRoot, revocation: opts.revocation });

  function authorizeReport(
    req: Request,
    res: Response,
    next: NextFunction
  ): { dir: string; manifest: ReportManifest } | null {
    const session = req.session!;
    const dir = findReportDir(opts.config.dataRoot, session.slug, req.params.id);
    if (!dir) {
      const owner = findReportOwner(opts.config.dataRoot, req.params.id);
      const crossUser = Boolean(owner && owner !== session.slug);
      auditDeny({
        dataRoot: opts.config.dataRoot,
        slug: session.slug,
        actor: session.subject,
        action: 'report.read',
        reason: crossUser ? 'forbidden' : 'not_found',
        correlationId: req.correlationId
      });
      next(
        crossUser
          ? new AppError(403, 'forbidden', 'Report is not available')
          : new AppError(404, 'not_found', 'Report not found')
      );
      return null;
    }
    const manifest = JSON.parse(
      fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')
    ) as ReportManifest;
    if (!verifyReport(opts.config.dataRoot, session.slug, manifest)) {
      auditDeny({
        dataRoot: opts.config.dataRoot,
        slug: session.slug,
        actor: session.subject,
        action: 'report.read',
        reason: 'storage_unavailable',
        correlationId: req.correlationId
      });
      next(new AppError(503, 'storage_unavailable', 'Report integrity check failed'));
      return null;
    }
    auditRead({
      dataRoot: opts.config.dataRoot,
      slug: session.slug,
      actor: session.subject,
      action: 'report.read',
      correlationId: req.correlationId
    });
    return { dir, manifest };
  }

  router.post('/build', require, async (req, res, next) => {
    try {
      const session = req.session!;
      const correlationId = req.correlationId ?? newId();
      const assertion = signAssertion(opts.config.internalKey, {
        slug: session.slug,
        subject: session.subject,
        correlation_id: correlationId,
        method: 'POST',
        path: '/reports/build',
        body_sha256: sha256(req.body ?? {}),
        exp: Math.floor(Date.now() / 1000) + 60
      });
      const response = await fetch(`${opts.config.orchestratorUrl}/reports/build`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-pt-assertion': JSON.stringify(assertion),
          'x-correlation-id': correlationId
        },
        body: JSON.stringify(req.body ?? {})
      });
      res.status(response.status).type('application/json').send(await response.text());
    } catch {
      next(new AppError(502, 'assessment_failed', 'Assessment service is unreachable'));
    }
  });

  router.get('/', require, (req, res) => {
    const reports = reportDirs(opts.config, req.session!.slug).map((dir) =>
      JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
    );
    auditRead({
      dataRoot: opts.config.dataRoot,
      slug: req.session!.slug,
      actor: req.session!.subject,
      action: 'report.read',
      correlationId: req.correlationId
    });
    res.json({ reports });
  });

  router.get('/:id', require, (req, res, next) => {
    const found = authorizeReport(req, res, next);
    if (!found) return;
    res.json(found.manifest);
  });

  router.get('/:id/summary', require, (req, res, next) => {
    const found = authorizeReport(req, res, next);
    if (!found) return;
    res.type('text/markdown').send(fs.readFileSync(path.join(found.dir, 'SUMMARY.md')));
  });

  router.get('/:id/report', require, (req, res, next) => {
    const found = authorizeReport(req, res, next);
    if (!found) return;
    res.type('text/html').send(fs.readFileSync(path.join(found.dir, 'report.html')));
  });

  return router;
}
