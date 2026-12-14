import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ProblemDetails } from './types.js';

export type ProblemCode = ProblemDetails['code'];

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ProblemCode,
    message: string,
    readonly errors?: { field: string; message: string }[]
  ) {
    super(message);
  }
}

export const correlationMiddleware = (): RequestHandler => (req, res, next) => {
  const incoming = req.header('x-correlation-id');
  const id = incoming && incoming.length <= 64 ? incoming : randomUUID();
  (req as Request & { correlationId: string }).correlationId = id;
  res.setHeader('x-correlation-id', id);
  next();
};

export function problemDocument(error: AppError, correlationId: string): ProblemDetails {
  return {
    type: 'about:blank',
    title: error.code.replace(/_/g, ' '),
    status: error.status,
    code: error.code,
    correlation_id: correlationId,
    detail: error.message,
    ...(error.errors ? { errors: error.errors } : {})
  };
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const error =
    err instanceof AppError
      ? err
      : new AppError(500, 'internal_error', 'Internal server error');
  const correlationId =
    (req as Request & { correlationId?: string }).correlationId ?? randomUUID();
  res
    .status(error.status)
    .type('application/problem+json')
    .json(problemDocument(error, correlationId));
}

export const notFound = (): AppError => new AppError(404, 'not_found', 'Not found');
