import { hmac, verifyHmac } from './canonical.js';

export type Assertion = {
  slug: string;
  subject: string;
  correlation_id: string;
  method: string;
  path: string;
  body_sha256: string;
  exp: number;
};

export type SignedAssertion = { assertion: string; signature: string };

export function signAssertion(key: string, assertion: Assertion): SignedAssertion {
  const payload = Buffer.from(JSON.stringify(assertion)).toString('base64url');
  return { assertion: payload, signature: hmac(key, assertion) };
}

export function verifyAssertion(
  key: string,
  signed: SignedAssertion,
  nowSeconds = Math.floor(Date.now() / 1000)
): Assertion | null {
  let parsed: Assertion;
  try {
    parsed = JSON.parse(Buffer.from(signed.assertion, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof parsed?.exp !== 'number' || parsed.exp <= nowSeconds) return null;
  return verifyHmac(key, parsed, signed.signature) ? parsed : null;
}
