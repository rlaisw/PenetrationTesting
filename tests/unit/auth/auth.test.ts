import { describe, expect, it } from 'vitest';
import { deriveSlug } from '../../../apps/gateway/src/auth/slug.js';
import { signContextToken, verifyContextToken } from '../../../apps/gateway/src/auth/context-token.js';
import { signAssertion, verifyAssertion } from '@pt/contracts';

describe('slug derivation', () => {
  it('is deterministic and user-specific', () => {
    const a = deriveSlug('tenant', 'alice');
    expect(a).toBe(deriveSlug('tenant', 'alice'));
    expect(a).not.toBe(deriveSlug('tenant', 'bob'));
    expect(a).toMatch(/^u-[a-f0-9]{16}$/);
  });
});

describe('context tokens', () => {
  it('roundtrips and rejects tampering and expiry', () => {
    const token = { slug: 'u-0123456789abcdef', correlation_id: 'c1', exp: 2000000000 };
    const raw = signContextToken('key', token);
    expect(verifyContextToken('key', raw, 1000)?.slug).toBe(token.slug);
    expect(verifyContextToken('other', raw, 1000)).toBeNull();
    expect(verifyContextToken('key', raw, 2000000001)).toBeNull();
  });
});

describe('gateway assertions', () => {
  const assertion = {
    slug: 'u-0123456789abcdef',
    subject: 'alice',
    correlation_id: 'c1',
    method: 'POST',
    path: '/strix/recon',
    body_sha256: 'a'.repeat(64),
    exp: 2000000000
  };

  it('verifies a valid assertion', () => {
    const signed = signAssertion('key', assertion);
    expect(verifyAssertion('key', signed, 1000)?.subject).toBe('alice');
  });

  it('rejects tampering and expiry', () => {
    const signed = signAssertion('key', assertion);
    expect(verifyAssertion('other', signed, 1000)).toBeNull();
    expect(verifyAssertion('key', signed, 2000000001)).toBeNull();
  });
});
