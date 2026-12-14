import { Router, type RequestHandler } from 'express';
import { AppError, newId } from '@pt/contracts';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction } from 'express';
import { ApprovalRepo, findReportDir, PhaseRepo, ScopeRepo, VerifiedRepo } from '@pt/store';
import { auditRead } from '../audit.js';
import type { Approval } from '@pt/contracts';
import type { GatewayConfig } from '../config.js';
import { verifyContextToken } from '../auth/context-token.js';
import { submitScope, type SubmitScopeInput } from '../scopes/service.js';

export function contextToken(config: GatewayConfig): RequestHandler {
  return (req, _res, next) => {
    const raw = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    const token = verifyContextToken(config.internalKey, raw);
    if (!token) return next(new AppError(401, 'unauthenticated', 'Invalid assistant context token'));
    req.contextToken = token;
    next();
  };
}

export function intakeRouter(config: GatewayConfig): Router {
  const router = Router();
  const context = contextToken(config);

  router.post('/scope', context, (req, res, next) => {
    try {
      const token = req.contextToken!;
      const result = submitScope({
        dataRoot: config.dataRoot,
        slug: token.slug,
        subject: token.slug,
        input: req.body as SubmitScopeInput,
        approvalKey: config.approvalKey,
        correlationId: token.correlation_id ?? newId()
      });
      res.status(201).json(result);
    } catch (error) {
      next(new AppError(400, 'invalid_payload', (error as Error).message));
    }
  });

  router.get('/status', context, (req, res) => {
    const slug = req.contextToken!.slug;
    auditRead({
      dataRoot: config.dataRoot,
      slug,
      actor: 'assistant',
      action: 'intake.status',
      correlationId: req.contextToken!.correlation_id
    });
    const scope = new ScopeRepo(config.dataRoot).current(slug);
    const runs = new PhaseRepo(config.dataRoot).list(slug);
    const approval =
      new ApprovalRepo(config.dataRoot)
        .list<Approval>(slug)
        .filter((item) => item.action === 'verify')
        .sort((a, b) => Date.parse(b.issued_at) - Date.parse(a.issued_at))[0] ?? null;
    res.json({
      scope_version: (scope as { version?: number } | null)?.version ?? null,
      runs: runs.length,
      approval: approval
        ? {
            action: approval.action,
            expires_at: approval.expires_at,
            expired: Date.parse(approval.expires_at) <= Date.now()
          }
        : null
    });
  });

  return router;
}

export function reportStatusHandler(config: GatewayConfig): RequestHandler {
  const context = contextToken(config);
  return (req, res, next) => {
    context(req, res, ((err?: unknown) => {
      if (err) return (next as NextFunction)(err);
      try {
        const token = req.contextToken!;
        const dir = findReportDir(config.dataRoot, token.slug, req.params.id);
        if (!dir) return next(new AppError(404, 'not_found', 'Report not found'));
        const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
        const findings = new VerifiedRepo(config.dataRoot).list<{
          finding_id: string;
          title: string;
          retest_status: string | null;
        }>(token.slug);
        res.json({
          report_id: manifest.report_id,
          kind: manifest.kind,
          published_at: manifest.published_at,
          findings: findings.map((finding) => ({
            finding_id: finding.finding_id,
            title: finding.title,
            retest_status: finding.retest_status
          }))
        });
      } catch (error) {
        next(error);
      }
    }) as NextFunction);
  };
}
