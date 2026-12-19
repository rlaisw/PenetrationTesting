import { describe, expect, it } from 'vitest';
import { renderHtml, renderSummary } from '@pt/store';
import { makeFinding } from '../../fixtures/orchestrator.js';

const hash = 'a'.repeat(64);

describe('verified-only report rendering', () => {
  it('shows the excluded unverified count without leaking details', () => {
    const finding = makeFinding(hash);
    finding.title = 'Confirmed issue';
    const summary = renderSummary([finding], null, { excluded: 3, guidanceAvailable: true });
    const html = renderHtml([finding], null, { excluded: 3, guidanceAvailable: true });
    expect(summary).toContain('Excluded unverified findings: 3');
    expect(html).toContain('Excluded unverified findings: 3');
    expect(summary).not.toContain('cannot-confirm');
    expect(html).not.toContain('cannot-confirm');
  });

  it('records unavailable guidance only when Cybermes was missing', () => {
    const finding = makeFinding(hash);
    expect(renderSummary([finding], null, { guidanceAvailable: false })).toContain(
      'Package guidance: unavailable'
    );
    expect(renderSummary([finding], null, { guidanceAvailable: true })).not.toContain(
      'Package guidance: unavailable'
    );
  });
});
