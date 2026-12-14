import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { AppError, newId, type Hint, type PhaseRun } from '@pt/contracts';
import { rateLimit, acquireRun, releaseRun, targetAllowed } from '@pt/guardrails';
import { appendAudit, PhaseRepo, writeHint, workspaceDir } from '@pt/store';
import type { OrchestratorConfig } from '../config.js';
import type { ReconAdapter, ScanAdapter } from '@pt/services';
import { completeRun, failRun, latestCompleted, newRun } from '../phases/state.js';
import { deny, gates } from '../phases/gates.js';
import { withEgress } from '../runtime/egress.js';

type Adapters = { recon?: ReconAdapter; scan?: ScanAdapter };

export function strixRouter(opts: { config: OrchestratorConfig; adapters: Adapters }): Router {
  const router = Router();

  router.post('/recon', async (req, res, next) => {
    const slug = req.slug!;
    const scopeHash = String(req.body?.scope_hash ?? '');
    let createdRun: PhaseRun | null = null;
    let acquired = false;
    try {
      const scope = gates(opts.config, req, slug, scopeHash, 'recon');
      const limited = rateLimit(slug, opts.config.rateLimitPerMin);
      if (!limited.allow) deny(opts.config, req, 'recon', 'rate_limited', 429, 'rate_limited');
      if (!acquireRun(slug)) deny(opts.config, req, 'recon', 'phase_conflict', 409, 'phase_conflict');
      acquired = true;
      if (!opts.adapters.recon) throw new AppError(502, 'assessment_failed', 'Recon adapter not configured');

      appendAudit(opts.config.dataRoot, slug, {
        correlation_id: req.correlationId ?? newId(),
        timestamp: new Date().toISOString(),
        slug,
        actor: req.actor ?? 'system',
        action: 'phase.start:recon',
        phase: 'recon',
        input_hash: null,
        decision: 'allow',
        reason: ''
      });
      createdRun = newRun(slug, scopeHash, 'recon');
      new PhaseRepo(opts.config.dataRoot).save(slug, createdRun as unknown as Record<string, unknown>);

      const reconAdapter = opts.adapters.recon;
      const result = await withEgress(opts.config, scope.targets, () =>
        reconAdapter.recon({
          slug,
          scopeHash,
          correlationId: req.correlationId ?? newId(),
          outDir: path.join(workspaceDir(opts.config.dataRoot, slug), 'hints', 'recon'),
          timeoutMs: opts.config.runTimeoutMs,
          targets: scope.targets
        })
      );
      if (!result.ok) {
        const failed = failRun(createdRun, result.code, result.message);
        new PhaseRepo(opts.config.dataRoot).save(slug, failed as unknown as Record<string, unknown>);
        throw new AppError(result.code === 'timeout' ? 504 : 502, result.code === 'timeout' ? 'assessment_timeout' : 'assessment_failed', result.message);
      }
      for (const hint of result.value.hints as Hint[]) {
        if (!targetAllowed(scope, hint.target)) {
          const failed = failRun(createdRun, 'invalid_output', 'hint out of scope');
          new PhaseRepo(opts.config.dataRoot).save(slug, failed as unknown as Record<string, unknown>);
          throw new AppError(502, 'assessment_failed', 'Recon produced an out-of-scope hint');
        }
        writeHint(opts.config.dataRoot, { ...hint, slug, scope_hash: scopeHash, phase: 'recon' });
      }
      const completed = completeRun(createdRun, result.value.outputHash);
      new PhaseRepo(opts.config.dataRoot).save(slug, completed as unknown as Record<string, unknown>);
      fs.writeFileSync(
        path.join(workspaceDir(opts.config.dataRoot, slug), 'phases', `${completed.phase_run_id}.assets.json`),
        JSON.stringify({ assetsManifestPath: result.value.assetsManifestPath })
      );
      res.status(202).json({ phase_run_id: completed.phase_run_id, status: completed.status });
    } catch (error) {
      next(error);
    } finally {
      if (acquired) releaseRun(slug);
    }
  });

  router.post('/scan', async (req, res, next) => {
    const slug = req.slug!;
    const scopeHash = String(req.body?.scope_hash ?? '');
    let createdRun: PhaseRun | null = null;
    let acquired = false;
    try {
      const scope = gates(opts.config, req, slug, scopeHash, 'scan');
      const runs = new PhaseRepo(opts.config.dataRoot).list<PhaseRun>(slug);
      const recon = latestCompleted(runs, 'recon', scopeHash);
      if (!recon) deny(opts.config, req, 'scan', 'phase_order:scan_requires_recon', 409, 'phase_conflict');
      if (!rateLimit(slug, opts.config.rateLimitPerMin).allow) {
        deny(opts.config, req, 'scan', 'rate_limited', 429, 'rate_limited');
      }
      if (!acquireRun(slug)) deny(opts.config, req, 'scan', 'phase_conflict', 409, 'phase_conflict');
      acquired = true;
      if (!opts.adapters.scan) throw new AppError(502, 'assessment_failed', 'Scan adapter not configured');

      appendAudit(opts.config.dataRoot, slug, {
        correlation_id: req.correlationId ?? newId(),
        timestamp: new Date().toISOString(),
        slug,
        actor: req.actor ?? 'system',
        action: 'phase.start:scan',
        phase: 'scan',
        input_hash: null,
        decision: 'allow',
        reason: ''
      });
      createdRun = newRun(slug, scopeHash, 'scan');
      new PhaseRepo(opts.config.dataRoot).save(slug, createdRun as unknown as Record<string, unknown>);
      const assetsFile = path.join(
        workspaceDir(opts.config.dataRoot, slug),
        'phases',
        `${recon!.phase_run_id}.assets.json`
      );
      const assets = fs.existsSync(assetsFile)
        ? (JSON.parse(fs.readFileSync(assetsFile, 'utf8')) as { assetsManifestPath: string })
        : { assetsManifestPath: '' };
      const scanAdapter = opts.adapters.scan;
      const result = await withEgress(opts.config, scope.targets, () =>
        scanAdapter.scan({
          slug,
          scopeHash,
          correlationId: req.correlationId ?? newId(),
          outDir: path.join(workspaceDir(opts.config.dataRoot, slug), 'hints', 'scan'),
          timeoutMs: opts.config.runTimeoutMs,
          assetsManifestPath: assets.assetsManifestPath
        })
      );
      if (!result.ok) {
        const failed = failRun(createdRun, result.code, result.message);
        new PhaseRepo(opts.config.dataRoot).save(slug, failed as unknown as Record<string, unknown>);
        throw new AppError(result.code === 'timeout' ? 504 : 502, result.code === 'timeout' ? 'assessment_timeout' : 'assessment_failed', result.message);
      }
      for (const hint of result.value.hints as Hint[]) {
        if (!targetAllowed(scope, hint.target)) {
          const failed = failRun(createdRun, 'invalid_output', 'hint out of scope');
          new PhaseRepo(opts.config.dataRoot).save(slug, failed as unknown as Record<string, unknown>);
          throw new AppError(502, 'assessment_failed', 'Scan produced an out-of-scope hint');
        }
        writeHint(opts.config.dataRoot, { ...hint, slug, scope_hash: scopeHash, phase: 'scan' });
      }
      const completed = completeRun(createdRun, result.value.outputHash);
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
