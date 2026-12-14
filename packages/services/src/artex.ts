import type { CallContext, Result, VerifyAdapter } from './types.js';

export class HttpArtex implements VerifyAdapter {
  constructor(private readonly baseUrl: string) {}

  async verify(ctx: CallContext & { hints: unknown[] }): Promise<Result<{ outputHash: string; findings: [] }>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ctx.timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl}/verify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(ctx),
        signal: controller.signal
      });
      if (!response.ok) {
        return { ok: false, code: 'upstream_failed', message: `artex responded ${response.status}` };
      }
      return { ok: true, value: (await response.json()) as { outputHash: string; findings: [] } };
    } catch (error) {
      const timedOut = (error as Error).name === 'AbortError';
      return {
        ok: false,
        code: timedOut ? 'timeout' : 'upstream_failed',
        message: timedOut ? 'artex timed out' : 'artex request failed'
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
