import { describe, expect, it } from 'vitest';
import { validate, type ReportManifest } from '@pt/contracts';
import { artifactHashes } from '@pt/store';

const base = (): ReportManifest => {
  const artifact = artifactHashes('# Report\n', '<h1>Report</h1>');
  return {
    report_id: '11111111-1111-4111-8111-111111111111',
    kind: 'initial',
    slug: 'u-0123456789abcdef',
    scope_hash: 'a'.repeat(64),
    phase_run_ids: [
      '22222222-2222-4222-8222-222222222222',
      '33333333-3333-4333-8333-333333333333'
    ],
    published_at: new Date().toISOString(),
    artifacts: artifact,
    draft_included: false
  } as ReportManifest;
};

describe('report manifest role fields', () => {
  it('accepts excluded_unverified and guidance availability', () => {
    const manifest = { ...base(), excluded_unverified: 2, guidance: { available: false } };
    expect(validate('reportManifest', manifest)).toEqual({ ok: true });
  });

  it('rejects a negative excluded count', () => {
    const manifest = { ...base(), excluded_unverified: -1 };
    expect(validate('reportManifest', manifest).ok).toBe(false);
  });

  it('stays compatible with manifests written before the role fields', () => {
    expect(validate('reportManifest', base())).toEqual({ ok: true });
  });
});
