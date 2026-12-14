import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  artifactHashes,
  ensureWorkspace,
  publishReport,
  renderHtml,
  renderSummary,
  verifyReport
} from '@pt/store';
import type { ReportManifest } from '@pt/contracts';
import { tempRoot } from '../../fixtures/harness.js';
import { makeFinding } from '../../fixtures/orchestrator.js';

const slug = 'u-0123456789abcdef';
const hash = 'a'.repeat(64);

describe('report builder', () => {
  it('renders verified findings and a clearly labeled draft', () => {
    const findings = [makeFinding(hash)];
    const summary = renderSummary(findings, 'Apply patch X');
    const html = renderHtml(findings, 'Apply patch X');
    expect(summary).toContain('Verified issue');
    expect(summary).toContain('Remediation Draft (unverified)');
    expect(html).toContain('Verified issue');
    expect(html).toContain('Remediation Draft (unverified)');
  });

  it('publishes immutable artifacts that verify and cannot be rewritten', () => {
    const root = tempRoot();
    ensureWorkspace(root, slug);
    const summary = '# Report\n';
    const html = '<h1>Report</h1>';
    const manifest = {
      report_id: '11111111-1111-4111-8111-111111111111',
      kind: 'initial' as const,
      slug,
      scope_hash: hash,
      phase_run_ids: [
        '22222222-2222-4222-8222-222222222222',
        '33333333-3333-4333-8333-333333333333'
      ],
      published_at: new Date().toISOString(),
      artifacts: artifactHashes(summary, html),
      draft_included: false
    } as ReportManifest;
    publishReport(root, slug, manifest, summary, html);
    expect(verifyReport(root, slug, manifest)).toBe(true);

    const file = path.join(root, slug, 'reports', `report-${manifest.report_id}`, 'SUMMARY.md');
    expect(() => fs.writeFileSync(file, 'tampered')).toThrow();
    expect(verifyReport(root, slug, manifest)).toBe(true);

    fs.chmodSync(file, 0o640);
    fs.writeFileSync(file, 'tampered');
    expect(verifyReport(root, slug, manifest)).toBe(false);
  });
});
