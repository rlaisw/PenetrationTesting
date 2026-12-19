import { describe, expect, it } from 'vitest';
import { mapAdapterError } from '@pt/services';
import { validateHintMapping } from '@pt/services';

describe('package error and hint mapping', () => {
  it('maps adapter errors to the install taxonomy', () => {
    expect(mapAdapterError('timeout')).toBe('package_timeout');
    expect(mapAdapterError('out_of_scope')).toBe('policy_denied');
    expect(mapAdapterError('legacy_error')).toBe('package_failed');
  });

  it('enforces package lanes for hints', () => {
    const hint = {
      hint_id: '11111111-1111-4111-8111-111111111111',
      phase: 'sop' as const,
      slug: 'u-0123456789abcdef',
      scope_hash: 'a'.repeat(64),
      target: 'example.test',
      source_package: 'cybermes' as const,
      title: 'SOP',
      evidence_ref: 'sop.md',
      detail: {},
      created_at: new Date().toISOString()
    };
    expect(
      validateHintMapping({
        package: 'cybermes',
        source_ref: 'mcp',
        parser: 'v1',
        lane: 'hints/sop',
        hints: [hint]
      }).ok
    ).toBe(true);
    expect(() =>
      validateHintMapping({
        package: 'cybermes',
        source_ref: 'mcp',
        parser: 'v1',
        lane: 'hints/recon',
        hints: [hint]
      })
    ).toThrow();
  });
});
