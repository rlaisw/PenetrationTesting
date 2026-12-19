import path from 'node:path';
import { Router } from 'express';
import { AppError, newId, type Hint, type PhaseRun, type VerifiedFinding } from '@pt/contracts';
import { acquireRun, rateLimit, releaseRun, targetAllowed } from '@pt/guardrails';
import { appendAudit, listCandidates, listHints, PhaseRepo, VerifiedRepo, workspaceDir } from '@pt/store';
import type { OrchestratorConfig } from '../config.js';
import { mergeCandidates, type VerifyAdapter } from '@pt/services';
import { completeRun, failRun, newRun } from '../phases/state.js';
import { deny, gates } from '../phases/gates.js';
import { auditOrFail } from '../phases/audit.js';

export function verifyRouter(opts: { config: OrchestratorConfig; adapter?: VerifyAdapter }): Router {
  const router = Router();

  router.post('/', async (req, res, next) => {
    const slug = req.slug!;
    const scopeHash = String(req.body?.scope_hash ?? '');
    let run: PhaseRun | null = null;
    let acquired = false;
    try {
      const scope = gates(opts.config, req, slug, scopeHash, 'verify');
      if (!rateLimit(slug, opts.config.rateLimitPerMin).allow) {
        deny(opts.config, req, 'verify', 'rate_limited', 429, 'rate_limited');
      }
      if (!acquireRun(slug)) deny(opts.config, req, 'verify', 'phase_conflict', 409, 'phase_conflict');
      acquired = true;
      if (!opts.adapter) {
        appendAudit(opts.config.dataRoot, slug, {
          correlation_id: req.correlationId ?? newId(),
          timestamp: new Date().toISOString(),
          slug,
          actor: req.actor ?? 'system',
          action: 'phase.deny:verify',
          phase: 'verify',
          input_hash: null,
          decision: 'deny',
          reason: 'not_ready'
        });
        throw new AppError(503, 'assessment_failed', 'Verification role (ARTEX) is not configured');
      }

      auditOrFail(opts.config.dataRoot, slug, {
        correlation_id: req.correlationId ?? newId(),
        timestamp: new Date().toISOString(),
        slug,
        actor: req.actor ?? 'system',
        action: 'phase.start:verify',
        phase: 'verify',
        input_hash: null,
        decision: 'allow',
        reason: ''
      });
      run = newRun(slug, scopeHash, 'verify');
      new PhaseRepo(opts.config.dataRoot).save(slug, run as unknown as Record<string, unknown>);

      const merged = mergeCandidates(listCandidates(opts.config.dataRoot, slug)).merged;
      const sources = new Map(
        merged.map((candidate) => [candidate.hint_id, candidate.sources ?? [candidate.source_package]])
      );
      const ordered: Hint[] = [
        ...merged,
        ...listHints(opts.config.dataRoot, slug, 'recon'),
        ...listHints(opts.config.dataRoot, slug, 'sop')
      ];
      const hints =
        opts.config.artexMaxHints > 0 ? ordered.slice(0, opts.config.artexMaxHints) : ordered;
      const result = await opts.adapter.verify({
        slug,
        scopeHash,
        correlationId: req.correlationId ?? newId(),
        outDir: path.join(workspaceDir(opts.config.dataRoot, slug), 'verified'),
        timeoutMs: opts.config.artexVerifyTimeoutMs,
        hints
      });
      if (!result.ok) {
        const failed = failRun(run, result.code, result.message);
        new PhaseRepo(opts.config.dataRoot).save(slug, failed as unknown as Record<string, unknown>);
        appendAudit(opts.config.dataRoot, slug, {
          correlation_id: req.correlationId ?? newId(),
          timestamp: new Date().toISOString(),
          slug,
          actor: req.actor ?? 'system',
          action: 'phase.fail:verify',
          phase: 'verify',
          input_hash: null,
          decision: 'deny',
          reason: result.code
        });
        throw new AppError(
          result.code === 'timeout' ? 504 : 502,
          result.code === 'timeout' ? 'assessment_timeout' : 'assessment_failed',
          result.message
        );
      }
      const repo = new VerifiedRepo(opts.config.dataRoot);
      for (const rawFinding of result.value.findings as VerifiedFinding[]) {
        const allSources = rawFinding.hint_ids.flatMap((id) => sources.get(id) ?? []);
        const finding = {
          ...rawFinding,
          verification_mode: allSources.length > 0 && allSources.every((source) => source === 'artex-scan')
            ? 'self-verified'
            : 'independent'
        } as VerifiedFinding;
        if (!targetAllowed(scope, finding.target)) {
          const failed = failRun(run, 'invalid_output', 'finding out of scope');
          new PhaseRepo(opts.config.dataRoot).save(slug, failed as unknown as Record<string, unknown>);
          throw new AppError(502, 'assessment_failed', 'Verification produced an out-of-scope finding');
        }
        repo.save(slug, { ...finding, slug, scope_hash: scopeHash } as unknown as Record<string, unknown>);
      }
      const completed = completeRun(run, result.value.outputHash);
      new PhaseRepo(opts.config.dataRoot).save(slug, completed as unknown as Record<string, unknown>);
      res.status(202).json({ phase_run_id: completed.phase_run_id, status: completed.status });
    } catch (error) {
      next(error);
    } finally {
      if (acquired) releaseRun(slug);
    }
  });

  return router;
}
