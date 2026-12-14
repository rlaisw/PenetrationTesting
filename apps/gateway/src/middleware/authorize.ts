import type { RequestHandler } from 'express';
import { AppError } from '@pt/contracts';

export function rejectClientSlug(): RequestHandler {
  return (req, _res, next) => {
    const supplied =
      (req.query.slug as string | undefined) ??
      (typeof req.body === 'object' && req.body !== null
        ? (req.body as Record<string, unknown>).slug
        : undefined);
    if (typeof supplied === 'string' && supplied.length > 0) {
      return next(new AppError(403, 'forbidden', 'Client-supplied workspace identifiers are not allowed'));
    }
    next();
  };
}
