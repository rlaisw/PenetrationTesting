import { hmac, verifyHmac } from '@pt/contracts';

export type ContextToken = { slug: string; correlation_id: string; exp: number };

export function signContextToken(key: string, token: ContextToken): string {
  const payload = Buffer.from(JSON.stringify(token)).toString('base64url');
  return `${payload}.${hmac(key, token)}`;
}

export function verifyContextToken(
  key: string,
  raw: string | undefined,
  now = Math.floor(Date.now() / 1000)
): ContextToken | null {
  if (!raw) return null;
  const index = raw.lastIndexOf('.');
  if (index <= 0) return null;
  try {
    const token = JSON.parse(
      Buffer.from(raw.slice(0, index), 'base64url').toString('utf8')
    ) as ContextToken;
    if (!token?.slug || token.exp <= now) return null;
    return verifyHmac(key, token, raw.slice(index + 1)) ? token : null;
  } catch {
    return null;
  }
}
