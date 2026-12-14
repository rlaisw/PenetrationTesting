import { describe, expect, it } from 'vitest';
import { artifactHashes, ensureWorkspace, publishReport, renderHtml, renderSummary } from '@pt/store';
import type { ReportManifest } from '@pt/contracts';
import { tempRoot } from '../fixtures/harness.js';
import { makeFinding } from '../fixtures/orchestrator.js';

const slug = 'u-0123456789abcdef';
const hash = 'a'.repeat(64);

describe('performance smoke', () => {
  it('renders a 500-finding report under 2 seconds', () => {
    const findings = Array.from({ length: 500 }, () => makeFinding(hash));
    const start = performance.now();
    const html = renderHtml(findings, 'draft');
    const elapsed = performance.now() - start;
    expect(html.length).toBeGreaterThan(1000);
    expect(elapsed).toBeLessThan(2000);
  });

  it('publishes and verifies a large report under 2 seconds', () => {
    const root = tempRoot();
    ensureWorkspace(root, slug);
    const findings = Array.from({ length: 500 }, () => makeFinding(hash));
    const summary = renderSummary(findings, null);
    const html = renderHtml(findings, null);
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
    const start = performance.now();
    publishReport(root, slug, manifest, summary, html);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
