import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import canonicalize from 'canonicalize';

export const newId = (): string => randomUUID();

export function canonical(value: unknown): string {
  const out = canonicalize(value);
  if (out === undefined) throw new Error('value is not canonicalizable');
  return out;
}

export function sha256(value: unknown): string {
  const input = typeof value === 'string' ? value : canonical(value);
  return createHash('sha256').update(input).digest('hex');
}

export function hmac(key: string, value: unknown): string {
  const input = typeof value === 'string' ? value : canonical(value);
  return createHmac('sha256', key).update(input).digest('hex');
}

export function verifyHmac(key: string, value: unknown, signature: string): boolean {
  const expected = Buffer.from(hmac(key, value), 'hex');
  let given: Buffer;
  try {
    given = Buffer.from(signature, 'hex');
  } catch {
    return false;
  }
  return expected.length === given.length && timingSafeEqual(expected, given);
}
