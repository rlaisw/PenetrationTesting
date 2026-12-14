declare global {
  namespace Express {
    interface Request {
      correlationId?: string;
      slug?: string;
      actor?: string;
    }
  }
}

export {};
