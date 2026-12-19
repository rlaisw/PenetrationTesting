import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { AppError, newId, sha256, type Hint, type PhaseRun } from '@pt/contracts';
import { rateLimit, acquireRun, releaseRun, hintHost, targetAllowed } from '@pt/guardrails';
import { appendAudit, PhaseRepo, writeHint, workspaceDir } from '@pt/store';
import { auditOrFail } from '../phases/audit.js';
import type { OrchestratorConfig } from '../config.js';
import type { ReconAdapter, ScanAdapter } from '@pt/services';
import { completeRun, failRun, latestCompleted, newRun } from '../phases/state.js';
import { deny, gates } from '../phases/gates.js';
import { withEgress } from '../runtime/egress.js';

type Adapters = { recon?: ReconAdapter; scan?: ScanAdapter; artexScan?: ScanAdapter };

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

      auditOrFail(opts.config.dataRoot, slug, {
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
        const target = hintHost(hint.target);
        if (!targetAllowed(scope, target)) {
          const failed = failRun(createdRun, 'invalid_output', 'hint out of scope');
          new PhaseRepo(opts.config.dataRoot).save(slug, failed as unknown as Record<string, unknown>);
          throw new AppError(502, 'assessment_failed', 'Recon produced an out-of-scope hint');
        }
        writeHint(opts.config.dataRoot, { ...hint, target, slug, scope_hash: scopeHash, phase: 'recon' });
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

      auditOrFail(opts.config.dataRoot, slug, {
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
      const scanners: { name: 'strix' | 'artex'; adapter?: ScanAdapter }[] = [
        { name: 'strix', adapter: opts.adapters.scan },
        {
          name: 'artex',
          adapter: opts.config.artexScanEnabled ? opts.adapters.artexScan : undefined
        }
      ];
      if (!scanners.some((scanner) => scanner.adapter)) {
        throw new AppError(502, 'assessment_failed', 'No scan adapter is configured');
      }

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

      const statuses: Record<string, string> = {};
      const outcomes = await Promise.all(
        scanners.map(async (scanner) => {
          if (!scanner.adapter) {
            statuses[scanner.name] = 'disabled';
            return { scanner: scanner.name, hints: [] as Hint[], failed: false };
          }
          auditOrFail(opts.config.dataRoot, slug, {
            correlation_id: req.correlationId ?? newId(),
            timestamp: new Date().toISOString(),
            slug,
            actor: req.actor ?? 'system',
            action: `scan.start:${scanner.name}`,
            phase: 'scan',
            input_hash: null,
            decision: 'allow',
            reason: ''
          });
          try {
            const result = await withEgress(opts.config, scope.targets, () =>
              scanner.adapter!.scan({
                slug,
                scopeHash,
                correlationId: req.correlationId ?? newId(),
                outDir: path.join(
                  workspaceDir(opts.config.dataRoot, slug),
                  'hints',
                  scanner.name === 'artex' ? 'scan-artex' : 'scan'
                ),
                timeoutMs:
                  scanner.name === 'artex'
                    ? opts.config.artexScanTimeoutMs
                    : opts.config.runTimeoutMs,
                assetsManifestPath: assets.assetsManifestPath
              })
            );
            if (!result.ok) {
              statuses[scanner.name] = 'failed';
              appendAudit(opts.config.dataRoot, slug, {
                correlation_id: req.correlationId ?? newId(),
                timestamp: new Date().toISOString(),
                slug,
                actor: req.actor ?? 'system',
                action: 'scan.fail',
                phase: 'scan',
                input_hash: null,
                decision: 'deny',
                reason: `scan_failed:${scanner.name}`
              });
              return { scanner: scanner.name, hints: [] as Hint[], failed: true, code: result.code };
            }
            statuses[scanner.name] = 'ran';
            return { scanner: scanner.name, hints: result.value.hints as Hint[], failed: false };
          } catch (error) {
            statuses[scanner.name] = 'failed';
            console.error(`scan_error:${scanner.name}`, (error as Error).message);
            return { scanner: scanner.name, hints: [] as Hint[], failed: true, code: 'scan_error', error };
          }
        })
      );

      if (outcomes.every((outcome) => outcome.failed)) {
        const failed = failRun(createdRun, 'assessment_failed', 'all scanners failed');
        new PhaseRepo(opts.config.dataRoot).save(slug, failed as unknown as Record<string, unknown>);
        throw new AppError(502, 'assessment_failed', 'All scanners failed');
      }

      let written = 0;
      for (const outcome of outcomes) {
        if (outcome.failed) continue;
        const capped =
          outcome.scanner === 'artex' && opts.config.artexScanMaxHints > 0
            ? outcome.hints.slice(0, opts.config.artexScanMaxHints)
            : outcome.hints;
        for (const hint of capped) {
          const target = hintHost(hint.target);
          if (!targetAllowed(scope, target)) {
            appendAudit(opts.config.dataRoot, slug, {
              correlation_id: req.correlationId ?? newId(),
              timestamp: new Date().toISOString(),
              slug,
              actor: req.actor ?? 'system',
              action: 'scan.reject',
              phase: 'scan',
              input_hash: null,
              decision: 'deny',
              reason: 'out_of_scope'
            });
            continue;
          }
          const lane = outcome.scanner === 'artex' ? 'scan-artex' : 'scan';
          writeHint(opts.config.dataRoot, {
            ...hint,
            target,
            lane,
            phase: 'scan',
            slug,
            scope_hash: scopeHash,
            source_package: outcome.scanner === 'artex' ? 'artex-scan' : 'strix-scan'
          });
          written += 1;
        }
      }

      auditOrFail(opts.config.dataRoot, slug, {
        correlation_id: req.correlationId ?? newId(),
        timestamp: new Date().toISOString(),
        slug,
        actor: req.actor ?? 'system',
        action: 'scan.merge',
        phase: 'scan',
        input_hash: null,
        decision: 'allow',
        reason: ''
      });
      const completed = completeRun(createdRun, sha256({ hints: written, scanners: statuses }));
      new PhaseRepo(opts.config.dataRoot).save(slug, completed as unknown as Record<string, unknown>);
      fs.writeFileSync(
        path.join(workspaceDir(opts.config.dataRoot, slug), 'phases', `${completed.phase_run_id}.scanners.json`),
        JSON.stringify(statuses)
      );
      res.status(202).json({
        phase_run_id: completed.phase_run_id,
        status: completed.status,
        hints: written,
        scanners: statuses
      });
    } catch (error) {
      next(error);
    } finally {
      if (acquired) releaseRun(slug);
    }
  });

  return router;
}
