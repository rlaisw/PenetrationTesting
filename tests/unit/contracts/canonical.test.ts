import { describe, expect, it } from 'vitest';
import { hmac, sha256, verifyHmac } from '@pt/contracts';

describe('canonical hashing', () => {
  it('is key-order independent', () => {
    expect(sha256({ a: 1, b: 2 })).toBe(sha256({ b: 2, a: 1 }));
  });

  it('changes when content changes', () => {
    expect(sha256({ a: 1 })).not.toBe(sha256({ a: 2 }));
  });

  it('verifies HMAC signatures', () => {
    const sig = hmac('key', { a: 1 });
    expect(verifyHmac('key', { a: 1 }, sig)).toBe(true);
    expect(verifyHmac('other', { a: 1 }, sig)).toBe(false);
  });

  it('rejects a tampered signature', () => {
    const sig = hmac('key', { a: 1 });
    expect(verifyHmac('key', { a: 2 }, sig)).toBe(false);
  });
});
