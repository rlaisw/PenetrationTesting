const buckets = new Map<string, { tokens: number; updated: number }>();
const running = new Set<string>();

export function rateLimit(
  slug: string,
  limitPerMin: number,
  now = Date.now()
): { allow: boolean; retryAfterMs?: number } {
  const bucket = buckets.get(slug) ?? { tokens: limitPerMin, updated: now };
  const refill = ((now - bucket.updated) / 60000) * limitPerMin;
  bucket.tokens = Math.min(limitPerMin, bucket.tokens + refill);
  bucket.updated = now;
  buckets.set(slug, bucket);
  if (bucket.tokens < 1) {
    return { allow: false, retryAfterMs: Math.ceil(((1 - bucket.tokens) / limitPerMin) * 60000) };
  }
  bucket.tokens -= 1;
  return { allow: true };
}

export function acquireRun(slug: string): boolean {
  if (running.has(slug)) return false;
  running.add(slug);
  return true;
}

export function releaseRun(slug: string): void {
  running.delete(slug);
}

export function isRunning(slug: string): boolean {
  return running.has(slug);
}
