import fs from 'node:fs';
import path from 'node:path';
import { sha256, validate, type ReportManifest, type VerifiedFinding } from '@pt/contracts';
import { fileSha256, writeJsonAtomic } from './fs.js';
import { workspaceDir } from './paths.js';

const esc = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export type ReportExtras = {
  excluded?: number;
  guidanceAvailable?: boolean;
  scanners?: Record<string, { status: string; candidates: number; confirmed: number }>;
};

export function renderSummary(
  findings: VerifiedFinding[],
  draft: string | null,
  extras: ReportExtras = {}
): string {
  const lines = ['# Penetration Test Report', '', `Verified findings: ${findings.length}`, ''];
  if (extras.excluded) lines.push(`Excluded unverified findings: ${extras.excluded}`, '');
  if (extras.guidanceAvailable === false) lines.push('Package guidance: unavailable', '');
  if (extras.scanners) {
    lines.push('Scanner coverage:', '');
    for (const [name, coverage] of Object.entries(extras.scanners)) {
      lines.push(`- ${name}: ${coverage.status} (${coverage.candidates} candidates, ${coverage.confirmed} confirmed)`);
    }
    lines.push('');
  }
  for (const f of findings) {
    lines.push(`## ${f.title}`, '', `- Severity: ${f.severity}`, `- Target: ${f.target}`, '');
    if (f.retest_status) lines.push(`- Retest status: ${f.retest_status}`, '');
    lines.push(f.description, '');
  }
  if (draft) lines.push('---', '', '## Remediation Draft (unverified)', '', draft, '');
  return lines.join('\n');
}

export function renderHtml(
  findings: VerifiedFinding[],
  draft: string | null,
  extras: ReportExtras = {}
): string {
  const items = findings
    .map(
      (f) =>
        `<section><h2>${esc(f.title)}</h2><p><b>Severity:</b> ${esc(f.severity)} ` +
        `<b>Target:</b> ${esc(f.target)}` +
        (f.retest_status ? ` <b>Retest:</b> ${esc(f.retest_status)}` : '') +
        `</p><p>${esc(f.description)}</p></section>`
    )
    .join('\n');
  const draftSection = draft
    ? `<section class="draft"><h2>Remediation Draft (unverified)</h2><pre>${esc(draft)}</pre></section>`
    : '';
  const excluded = extras.excluded
    ? `<p>Excluded unverified findings: ${extras.excluded}</p>`
    : '';
  const guidance = extras.guidanceAvailable === false ? '<p>Package guidance: unavailable</p>' : '';
  const coverage = extras.scanners
    ? `<p>Scanner coverage:</p><ul>${Object.entries(extras.scanners)
        .map(([name, item]) => `<li>${name}: ${item.status} (${item.candidates} candidates, ${item.confirmed} confirmed)</li>`)
        .join('')}</ul>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Report</title></head><body><h1>Penetration Test Report</h1>${guidance}${coverage}${items}${excluded}${draftSection}</body></html>`;
}

export function publishReport(
  dataRoot: string,
  slug: string,
  manifest: ReportManifest,
  summaryMd: string,
  reportHtml: string
): void {
  publishReportAt(dataRoot, slug, `report-${manifest.report_id}`, manifest, summaryMd, reportHtml);
}

export function publishReportAt(
  dataRoot: string,
  slug: string,
  dirName: string,
  manifest: ReportManifest,
  summaryMd: string,
  reportHtml: string
): void {
  const result = validate('reportManifest', manifest);
  if (!result.ok) throw new Error(`invalid report manifest: ${result.errors[0]?.field}`);
  const dir = path.join(workspaceDir(dataRoot, slug), 'reports', dirName);
  fs.mkdirSync(dir, { recursive: true, mode: 0o750 });
  const summaryPath = path.join(dir, 'SUMMARY.md');
  const htmlPath = path.join(dir, 'report.html');
  fs.writeFileSync(summaryPath, summaryMd, { mode: 0o440 });
  fs.writeFileSync(htmlPath, reportHtml, { mode: 0o440 });
  writeJsonAtomic(path.join(dir, 'manifest.json'), manifest);
  fs.chmodSync(summaryPath, 0o440);
  fs.chmodSync(htmlPath, 0o440);
  fs.chmodSync(dir, 0o550);
}

export function findReportDir(
  dataRoot: string,
  slug: string,
  reportId: string
): string | null {
  const reports = path.join(workspaceDir(dataRoot, slug), 'reports');
  if (!fs.existsSync(reports)) return null;
  for (const name of fs.readdirSync(reports)) {
    const manifestPath = path.join(reports, name, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as ReportManifest;
      if (manifest.report_id === reportId) return path.join(reports, name);
    } catch {
      continue;
    }
  }
  return null;
}

export function verifyReport(dataRoot: string, slug: string, manifest: ReportManifest): boolean {
  const found = findReportDir(dataRoot, slug, manifest.report_id);
  if (!found) return false;
  const dir = found;
  const summaryPath = path.join(dir, 'SUMMARY.md');
  const htmlPath = path.join(dir, 'report.html');
  if (!fs.existsSync(summaryPath) || !fs.existsSync(htmlPath)) return false;
  return (
    fileSha256(summaryPath) === manifest.artifacts.summary_md.sha256 &&
    fileSha256(htmlPath) === manifest.artifacts.report_html.sha256
  );
}

export function artifactHashes(summaryMd: string, reportHtml: string) {
  return {
    summary_md: { path: 'SUMMARY.md', sha256: sha256(summaryMd) },
    report_html: { path: 'report.html', sha256: sha256(reportHtml) }
  };
}
