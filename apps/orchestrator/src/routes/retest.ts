import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import {
  AppError,
  newId,
  type Approval,
  type Hint,
  type ReportManifest,
  type Scope,
  type VerifiedFinding
} from '@pt/contracts';
import { approvalGate, acquireRun, hintHost, releaseRun, targetAllowed } from '@pt/guardrails';
import {
  appendAudit,
  ApprovalRepo,
  artifactHashes,
  listCandidates,
  listHints,
  PhaseRepo,
  publishReportAt,
  renderHtml,
  renderSummary,
  ScopeRepo,
  VerifiedRepo,
  workspaceDir,
  writeHint,
  listAudit
} from '@pt/store';
import type { OrchestratorConfig } from '../config.js';
import { mergeCandidates, type ReconAdapter, type ScanAdapter, type VerifyAdapter } from '@pt/services';
import { completeRun, failRun, newRun } from '../phases/state.js';
import { auditOrFail } from '../phases/audit.js';
import { reportView } from '../phases/report-view.js';
import { withEgress } from '../runtime/egress.js';

export function retestRouter(opts: {
  config: OrchestratorConfig;
  adapters: { recon?: ReconAdapter; scan?: ScanAdapter; verify?: VerifyAdapter };
}): Router {
  const router = Router();

  router.post('/:id/retest', async (req, res, next) => {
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
        .find((item) => item.action === 'retest' && item.scope_hash === scopeHash) ?? null;
      const decision = approvalGate(approval, {
        scopeHash,
        action: 'retest',
        signingKey: opts.config.approvalKey
      });
      if (!decision.allow) {
        appendAudit(opts.config.dataRoot, slug, {
          correlation_id: req.correlationId ?? newId(),
          timestamp: new Date().toISOString(),
          slug,
          actor: req.actor ?? 'system',
          action: 'retest.deny',
          phase: 'retest',
          input_hash: null,
          decision: 'deny',
          reason: decision.reason
        });
        throw new AppError(428, 'approval_required', decision.reason);
      }
      if (!acquireRun(slug)) throw new AppError(409, 'phase_conflict', 'A run is already active');
      acquired = true;
      const { recon, scan, verify } = opts.adapters;
      if (!recon || !scan || !verify) {
        throw new AppError(502, 'assessment_failed', 'Assessment adapters are not configured');
      }

      appendAudit(opts.config.dataRoot, slug, {
        correlation_id: req.correlationId ?? newId(),
        timestamp: new Date().toISOString(),
        slug,
        actor: req.actor ?? 'system',
        action: 'retest.start',
        phase: 'retest',
        input_hash: null,
        decision: 'allow',
        reason: ''
      });

      const phaseRepo = new PhaseRepo(opts.config.dataRoot);

      const reconRun = newRun(slug, scopeHash, 'recon');
      phaseRepo.save(slug, reconRun as unknown as Record<string, unknown>);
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
      const reconResult = await withEgress(opts.config, scope.targets, () =>
        recon.recon({
          slug,
          scopeHash,
          correlationId: req.correlationId ?? newId(),
          outDir: path.join(workspaceDir(opts.config.dataRoot, slug), 'hints', 'recon'),
          timeoutMs: opts.config.runTimeoutMs,
          targets: scope.targets
        })
      );
      if (!reconResult.ok) {
        phaseRepo.save(slug, failRun(reconRun, reconResult.code, reconResult.message) as unknown as Record<string, unknown>);
        throw new AppError(reconResult.code === 'timeout' ? 504 : 502, reconResult.code === 'timeout' ? 'assessment_timeout' : 'assessment_failed', reconResult.message);
      }
      const reconDone = completeRun(reconRun, reconResult.value.outputHash);
      phaseRepo.save(slug, reconDone as unknown as Record<string, unknown>);
      for (const hint of reconResult.value.hints as Hint[]) {
        const target = hintHost(hint.target);
        if (targetAllowed(scope, target)) {
          writeHint(opts.config.dataRoot, { ...hint, target, slug, scope_hash: scopeHash, phase: 'recon' });
        }
      }

      const scanRun = newRun(slug, scopeHash, 'scan');
      phaseRepo.save(slug, scanRun as unknown as Record<string, unknown>);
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
      const scanResult = await withEgress(opts.config, scope.targets, () =>
        scan.scan({
          slug,
          scopeHash,
          correlationId: req.correlationId ?? newId(),
          outDir: path.join(workspaceDir(opts.config.dataRoot, slug), 'hints', 'scan'),
          timeoutMs: opts.config.runTimeoutMs,
          assetsManifestPath: reconResult.value.assetsManifestPath
        })
      );
      if (!scanResult.ok) {
        phaseRepo.save(slug, failRun(scanRun, scanResult.code, scanResult.message) as unknown as Record<string, unknown>);
        throw new AppError(scanResult.code === 'timeout' ? 504 : 502, scanResult.code === 'timeout' ? 'assessment_timeout' : 'assessment_failed', scanResult.message);
      }
      const scanDone = completeRun(scanRun, scanResult.value.outputHash);
      phaseRepo.save(slug, scanDone as unknown as Record<string, unknown>);
      for (const hint of scanResult.value.hints as Hint[]) {
        const target = hintHost(hint.target);
        if (targetAllowed(scope, target)) {
          writeHint(opts.config.dataRoot, { ...hint, target, slug, scope_hash: scopeHash, phase: 'scan' });
        }
      }

      const orderedHints = [
        ...mergeCandidates(listCandidates(opts.config.dataRoot, slug)).merged,
        ...listHints(opts.config.dataRoot, slug, 'recon'),
        ...listHints(opts.config.dataRoot, slug, 'sop')
      ];
      const hints =
        opts.config.artexMaxHints > 0
          ? orderedHints.slice(0, opts.config.artexMaxHints)
          : orderedHints;
      const verifyRun = newRun(slug, scopeHash, 'verify');
      phaseRepo.save(slug, verifyRun as unknown as Record<string, unknown>);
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
      const verifyResult = await verify.verify({
        slug,
        scopeHash,
        correlationId: req.correlationId ?? newId(),
        outDir: path.join(workspaceDir(opts.config.dataRoot, slug), 'verified'),
        timeoutMs: opts.config.runTimeoutMs,
        hints
      });
      if (!verifyResult.ok) {
        phaseRepo.save(slug, failRun(verifyRun, verifyResult.code, verifyResult.message) as unknown as Record<string, unknown>);
        throw new AppError(verifyResult.code === 'timeout' ? 504 : 502, verifyResult.code === 'timeout' ? 'assessment_timeout' : 'assessment_failed', verifyResult.message);
      }
      const verifyDone = completeRun(verifyRun, verifyResult.value.outputHash);
      phaseRepo.save(slug, verifyDone as unknown as Record<string, unknown>);

      const verifiedRepo = new VerifiedRepo(opts.config.dataRoot);
      const prior = verifiedRepo.list<VerifiedFinding>(slug);
      const newFindings = (verifyResult.value.findings as VerifiedFinding[])
        .map((finding) => ({ ...finding, target: hintHost(finding.target) }))
        .filter((finding) => targetAllowed(scope, finding.target));
      for (const existing of prior) {
        const existingTarget = hintHost(existing.target);
        const reproduced = newFindings.some(
          (finding) =>
            finding.title === existing.title &&
            finding.target === existingTarget &&
            finding.endpoint === existing.endpoint
        );
        const hinted = orderedHints.some(
          (hint) => hint.target === existingTarget && hint.title === existing.title
        );
        verifiedRepo.save(slug, {
          ...existing,
          retest_status: reproduced ? 'still-reproducible' : hinted ? 'cannot-confirm' : 'fixed'
        } as unknown as Record<string, unknown>);
      }
      for (const finding of newFindings) {
        verifiedRepo.save(slug, {
          ...finding,
          slug,
          scope_hash: scopeHash,
          retest_status: 'still-reproducible'
        } as unknown as Record<string, unknown>);
      }

      const statusesFile = path.join(
        workspaceDir(opts.config.dataRoot, slug),
        'phases',
        `${verifyDone.phase_run_id}.scanners.json`
      );
      const fallbackStatuses = fs.existsSync(statusesFile)
        ? (JSON.parse(fs.readFileSync(statusesFile, 'utf8')) as Record<string, 'ran' | 'failed' | 'disabled'>)
        : {};
      const view = reportView(
        verifiedRepo.list<VerifiedFinding>(slug),
        listCandidates(opts.config.dataRoot, slug),
        listAudit(opts.config.dataRoot, slug),
        fallbackStatuses
      );
      const { findings, excluded, guidanceAvailable } = view;
      const draftsDir = path.join(workspaceDir(opts.config.dataRoot, slug), 'drafts');
      const draft = fs.existsSync(draftsDir)
        ? fs
            .readdirSync(draftsDir)
            .filter((file) => file.endsWith('.md'))
            .map((file) => fs.readFileSync(path.join(draftsDir, file), 'utf8'))
            .join('\n\n')
        : null;
      const summary = renderSummary(findings, draft, { excluded, guidanceAvailable, scanners: view.scanners });
      const html = renderHtml(findings, draft, { excluded, guidanceAvailable, scanners: view.scanners });
      const reportsDir = path.join(workspaceDir(opts.config.dataRoot, slug), 'reports');
      const retests = fs.existsSync(reportsDir)
        ? fs.readdirSync(reportsDir).filter((name) => name.startsWith('retest-')).length
        : 0;
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
      const manifest: ReportManifest = {
        report_id: newId(),
        kind: 'retest',
        slug,
        scope_hash: scopeHash,
        phase_run_ids: [reconDone.phase_run_id, scanDone.phase_run_id, verifyDone.phase_run_id],
        published_at: new Date().toISOString(),
        artifacts: artifactHashes(summary, html),
        draft_included: Boolean(draft),
        excluded_unverified: excluded,
        guidance: { available: guidanceAvailable },
        scanners: view.scanners
      };
      auditOrFail(opts.config.dataRoot, slug, {
        correlation_id: req.correlationId ?? newId(),
        timestamp: new Date().toISOString(),
        slug,
        actor: req.actor ?? 'system',
        action: 'retest.publish',
        phase: 'retest',
        input_hash: null,
        decision: 'allow',
        reason: ''
      });
      publishReportAt(
        opts.config.dataRoot,
        slug,
        `retest-${stamp}-${retests + 1}`,
        manifest,
        summary,
        html
      );
      res.status(201).json(manifest);
    } catch (error) {
      next(error);
    } finally {
      if (acquired) releaseRun(slug);
    }
  });

  return router;
}
