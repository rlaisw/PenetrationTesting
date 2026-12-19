import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { AppError, newId, type PhaseRun, type ReportManifest, type VerifiedFinding } from '@pt/contracts';
import { listAudit, listCandidates, PhaseRepo, publishReport, VerifiedRepo, workspaceDir } from '@pt/store';
import { renderHtml, renderSummary, artifactHashes } from '@pt/store';
import type { OrchestratorConfig } from '../config.js';
import { latestCompleted } from '../phases/state.js';
import { gates } from '../phases/gates.js';
import { reportView } from '../phases/report-view.js';
import { auditOrFail } from '../phases/audit.js';

export function reportRouter(config: OrchestratorConfig): Router {
  const router = Router();

  router.post('/build', (req, res, next) => {
    const slug = req.slug!;
    const scopeHash = String(req.body?.scope_hash ?? '');
    try {
      gates(config, req, slug, scopeHash, 'verify');
      const runs = new PhaseRepo(config.dataRoot).list<PhaseRun>(slug);
      const recon = latestCompleted(runs, 'recon', scopeHash);
      const scan = latestCompleted(runs, 'scan', scopeHash);
      const verify = latestCompleted(runs, 'verify', scopeHash);
      if (!recon || !scan || !verify) {
        throw new AppError(409, 'phase_conflict', 'recon, scan and verify must complete first');
      }
      const statusesFile = path.join(workspaceDir(config.dataRoot, slug), 'phases', `${scan.phase_run_id}.scanners.json`);
      const statuses = fs.existsSync(statusesFile)
        ? (JSON.parse(fs.readFileSync(statusesFile, 'utf8')) as { strix?: 'ran' | 'failed' | 'disabled'; artex?: 'ran' | 'failed' | 'disabled' })
        : {};
      const allFindings = new VerifiedRepo(config.dataRoot).list<VerifiedFinding>(slug);
      const view = reportView(allFindings, listCandidates(config.dataRoot, slug), listAudit(config.dataRoot, slug), statuses);
      const { findings, excluded, guidanceAvailable } = view;
      const draftsDir = path.join(workspaceDir(config.dataRoot, slug), 'drafts');
      const draft = fs.existsSync(draftsDir)
        ? fs
            .readdirSync(draftsDir)
            .filter((file) => file.endsWith('.md'))
            .map((file) => fs.readFileSync(path.join(draftsDir, file), 'utf8'))
            .join('\n\n')
        : null;
      const summary = renderSummary(findings, draft, { excluded, guidanceAvailable, scanners: view.scanners });
      const html = renderHtml(findings, draft, { excluded, guidanceAvailable, scanners: view.scanners });
      const manifest: ReportManifest = {
        report_id: newId(),
        kind: 'initial',
        slug,
        scope_hash: scopeHash,
        phase_run_ids: [recon.phase_run_id, scan.phase_run_id, verify.phase_run_id],
        published_at: new Date().toISOString(),
        artifacts: artifactHashes(summary, html),
        draft_included: Boolean(draft),
        excluded_unverified: excluded,
        guidance: { available: guidanceAvailable },
        scanners: view.scanners
      };
      auditOrFail(config.dataRoot, slug, {
        correlation_id: req.correlationId ?? newId(),
        timestamp: new Date().toISOString(),
        slug,
        actor: req.actor ?? 'system',
        action: 'report.publish',
        phase: 'report',
        input_hash: null,
        decision: 'allow',
        reason: ''
      });
      publishReport(config.dataRoot, slug, manifest, summary, html);
      res.status(201).json(manifest);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
