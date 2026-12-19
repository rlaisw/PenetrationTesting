import path from 'node:path';
import { Router } from 'express';
import { AppError, newId, type Approval, type Hint, type Scope } from '@pt/contracts';
import { acquireRun, approvalGate, hintHost, rateLimit, releaseRun, targetAllowed } from '@pt/guardrails';
import { appendAudit, ApprovalRepo, ScopeRepo, workspaceDir, writeHint } from '@pt/store';
import { auditOrFail } from '../phases/audit.js';
import type { OrchestratorConfig } from '../config.js';
import type { SopAdapter } from '@pt/services';
import { withEgress } from '../runtime/egress.js';

export function sopRouter(opts: { config: OrchestratorConfig; adapter?: SopAdapter }): Router {
  const router = Router();

  router.post('/', async (req, res, next) => {
    const slug = req.slug!;
    const scopeHash = String(req.body?.scope_hash ?? '');
    let acquired = false;
    try {
      const scope = new ScopeRepo(opts.config.dataRoot).current<Scope>(slug);
      if (!scope) throw new AppError(404, 'not_found', 'No approved scope');
      if (scope.scope_hash !== scopeHash) {
        throw new AppError(409, 'stale_scope', 'Scope changed after approval');
      }
      const approval = new ApprovalRepo(opts.config.dataRoot)
        .list<Approval>(slug)
        .find((item) => item.action === 'recon' && item.scope_hash === scopeHash) ?? null;
      const decision = approvalGate(approval, {
        scopeHash,
        action: 'recon',
        signingKey: opts.config.approvalKey
      });
      if (!decision.allow) {
        throw new AppError(428, 'approval_required', decision.reason);
      }
      if (!rateLimit(slug, opts.config.rateLimitPerMin).allow) {
        throw new AppError(429, 'rate_limited', 'rate_limited');
      }
      if (!acquireRun(slug)) throw new AppError(409, 'phase_conflict', 'A run is already active');
      acquired = true;
      if (!opts.adapter) throw new AppError(502, 'assessment_failed', 'Cybermes is not configured');

      auditOrFail(opts.config.dataRoot, slug, {
        correlation_id: req.correlationId ?? newId(),
        timestamp: new Date().toISOString(),
        slug,
        actor: req.actor ?? 'system',
        action: 'sop.start',
        phase: 'sop',
        input_hash: null,
        decision: 'allow',
        reason: ''
      });

      const result = await withEgress(opts.config, scope.targets, () =>
        opts.adapter!.sop({
          slug,
          scopeHash,
          correlationId: req.correlationId ?? newId(),
          outDir: path.join(workspaceDir(opts.config.dataRoot, slug), 'hints', 'sop'),
          timeoutMs: opts.config.runTimeoutMs,
          topic: scope.targets.join(',')
        })
      );
      if (!result.ok) {
        appendAudit(opts.config.dataRoot, slug, {
          correlation_id: req.correlationId ?? newId(),
          timestamp: new Date().toISOString(),
          slug,
          actor: req.actor ?? 'system',
          action: 'sop.degraded',
          phase: 'sop',
          input_hash: null,
          decision: 'deny',
          reason: result.code === 'timeout' ? 'guidance_unavailable' : result.code
        });
        res.status(202).json({ hints: 0, guidance: 'unavailable' });
        return;
      }
      let written = 0;
      for (const hint of result.value.hints as Hint[]) {
        const target = hintHost(hint.target);
        if (!targetAllowed(scope, target)) continue;
        writeHint(opts.config.dataRoot, { ...hint, target, slug, scope_hash: scopeHash, phase: 'sop' });
        written += 1;
      }
      res.status(202).json({ hints: written });
    } catch (error) {
      if (error instanceof AppError && error.code !== 'invalid_payload') {
        try {
          appendAudit(opts.config.dataRoot, slug, {
            correlation_id: req.correlationId ?? newId(),
            timestamp: new Date().toISOString(),
            slug,
            actor: req.actor ?? 'system',
            action: 'sop.deny',
            phase: 'sop',
            input_hash: null,
            decision: 'deny',
            reason: error.code
          });
        } catch {
          // preserve the original failure
        }
      }
      next(error);
    } finally {
      if (acquired) releaseRun(slug);
    }
  });

  return router;
}
