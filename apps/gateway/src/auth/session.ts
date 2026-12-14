import type { Request, RequestHandler } from 'express';
import { hmac, verifyHmac } from '@pt/contracts';

export type Session = {
  subject: string;
  tenantId: string;
  displayName: string;
  slug: string;
};

const COOKIE = 'pt_session';

export function serializeSession(session: Session, secret: string): string {
  const payload = Buffer.from(JSON.stringify(session)).toString('base64url');
  return `${payload}.${hmac(secret, session)}`;
}

export function parseSession(raw: string | undefined, secret: string): Session | null {
  if (!raw) return null;
  const index = raw.lastIndexOf('.');
  if (index <= 0) return null;
  const payload = raw.slice(0, index);
  const signature = raw.slice(index + 1);
  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Session;
    if (!session?.subject || !session?.slug) return null;
    return verifyHmac(secret, session, signature) ? session : null;
  } catch {
    return null;
  }
}

export function readCookie(req: Request, name = COOKIE): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return undefined;
}

export function sessionMiddleware(secret: string): RequestHandler {
  return (req, _res, next) => {
    req.session = parseSession(readCookie(req), secret) ?? undefined;
    next();
  };
}

export function setSessionCookie(
  res: Parameters<RequestHandler>[1],
  session: Session,
  secret: string,
  secure = false
): void {
  res.cookie(COOKIE, serializeSession(session, secret), {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    maxAge: 8 * 60 * 60 * 1000
  });
}

export function clearSessionCookie(res: Parameters<RequestHandler>[1]): void {
  res.clearCookie(COOKIE);
}
