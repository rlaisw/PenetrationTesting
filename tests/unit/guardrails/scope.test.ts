import { describe, expect, it } from 'vitest';
import type { Scope } from '@pt/contracts';
import { checkTargets, normalizeTarget, targetAllowed } from '@pt/guardrails';
import { validScope } from '../../fixtures/harness.js';

const scope = {
  scope_id: '6f1c9d1e-0000-4000-8000-000000000001',
  version: 1,
  slug: 'u-0123456789abcdef',
  ...validScope,
  targets: ['example.test', '*.wild.test', '10.0.0.0/24'],
  exclusions: ['secret.example.test'],
  created_by: 'alice@example.test',
  created_at: new Date().toISOString(),
  scope_hash: 'a'.repeat(64)
} as unknown as Scope;

describe('scope guardrails', () => {
  it('normalizes targets', () => {
    expect(normalizeTarget(' Example.TEST. ')).toBe('example.test');
    expect(normalizeTarget('*.Wild.Test')).toBe('*.wild.test');
  });

  it('allows in-scope targets', () => {
    expect(targetAllowed(scope, 'example.test')).toBe(true);
    expect(targetAllowed(scope, 'a.wild.test')).toBe(true);
    expect(targetAllowed(scope, '10.0.0.7')).toBe(true);
  });

  it('denies out-of-scope, excluded, and wildcard-root targets', () => {
    expect(targetAllowed(scope, 'evil.test')).toBe(false);
    expect(targetAllowed(scope, 'secret.example.test')).toBe(false);
    expect(targetAllowed(scope, 'wild.test')).toBe(false);
    expect(targetAllowed(scope, '10.0.1.7')).toBe(false);
  });

  it('rejects a run with no targets or a bad target', () => {
    expect(checkTargets(scope, [])).toEqual({ allow: false, reason: 'scope_empty' });
    expect(checkTargets(scope, ['bad target'])).toEqual({ allow: false, reason: 'invalid_target' });
  });
});
