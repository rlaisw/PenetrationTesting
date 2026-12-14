import type { Session } from './auth/session.js';
import type { ContextToken } from './auth/context-token.js';

declare global {
  namespace Express {
    interface Request {
      session?: Session;
      correlationId?: string;
      contextToken?: ContextToken;
    }
  }
}

export {};

