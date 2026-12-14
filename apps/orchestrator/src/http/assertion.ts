import type { RequestHandler } from 'express';
import { AppError, sha256, verifyAssertion } from '@pt/contracts';

export function requireAssertion(internalKey: string): RequestHandler {
  return (req, _res, next) => {
    const raw = req.header('x-pt-assertion');
    if (!raw) return next(new AppError(403, 'forbidden', 'Missing gateway assertion'));
    let signed: { assertion: string; signature: string };
    try {
      signed = JSON.parse(raw);
    } catch {
      return next(new AppError(403, 'forbidden', 'Malformed gateway assertion'));
    }
    const assertion = verifyAssertion(internalKey, signed);
    if (!assertion) return next(new AppError(403, 'forbidden', 'Invalid gateway assertion'));
    if (assertion.method !== req.method || assertion.path !== req.originalUrl.split('?')[0]) {
      return next(new AppError(403, 'forbidden', 'Assertion does not match the request'));
    }
    if (assertion.body_sha256 !== sha256(req.body ?? {})) {
      return next(new AppError(403, 'forbidden', 'Assertion body hash mismatch'));
    }
    (req as typeof req & { slug: string }).slug = assertion.slug;
    (req as typeof req & { actor: string }).actor = assertion.subject;
    next();
  };
}
