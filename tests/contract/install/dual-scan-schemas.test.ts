import { describe, expect, it } from 'vitest';
import { validate } from '@pt/contracts';
import { artifactHashes } from '@pt/store';

describe('dual-scan contract additions', () => {
  it('accepts candidate provenance fields', () => {
    const hint = {
      hint_id: '11111111-1111-4111-8111-111111111111',
      phase: 'scan',
      lane: 'scan-artex',
      slug: 'u-0123456789abcdef',
      scope_hash: 'a'.repeat(64),
      target: '172.27.0.11',
      source_package: 'artex-scan',
      title: 'SQL injection',
      evidence_ref: 'artex:task/1',
      detail: { description: 'x' },
      created_at: new Date().toISOString(),
      endpoint: '/login',
      weakness_class: 'CWE-89',
      sources: ['artex-scan', 'strix-scan']
    };
    expect(validate('hint', hint)).toEqual({ ok: true });
  });

  it('accepts verification_mode on findings', () => {
    const finding = {
      finding_id: '11111111-1111-4111-8111-111111111111',
      slug: 'u-0123456789abcdef',
      scope_hash: 'a'.repeat(64),
      hint_ids: ['22222222-2222-4222-8222-222222222222'],
      title: 'SQLi',
      description: 'confirmed',
      severity: 'high',
      target: '172.27.0.11',
      endpoint: '/login',
      evidence_ref: 'artex:task/1',
      verified_at: new Date().toISOString(),
      verifier: 'artex',
      retest_status: 'still-reproducible',
      verification_mode: 'self-verified'
    };
    expect(validate('verifiedFinding', finding)).toEqual({ ok: true });
  });

  it('accepts scanner coverage in manifests', () => {
    const manifest = {
      report_id: '11111111-1111-4111-8111-111111111111',
      kind: 'initial',
      slug: 'u-0123456789abcdef',
      scope_hash: 'a'.repeat(64),
      phase_run_ids: ['22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'],
      published_at: new Date().toISOString(),
      artifacts: artifactHashes('summary', 'html'),
      draft_included: false,
      scanners: {
        strix: { status: 'ran', candidates: 2, confirmed: 1 },
        artex: { status: 'failed', candidates: 0, confirmed: 0 }
      }
    };
    expect(validate('reportManifest', manifest).ok).toBe(true);
  });
});
