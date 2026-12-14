import type { CallContext, Result, SopAdapter } from './types.js';

export class HttpCybermes implements SopAdapter {
  constructor(private readonly baseUrl: string) {}

  async sop(ctx: CallContext & { topic: string }): Promise<Result<{ outputHash: string; hints: [] }>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ctx.timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl}/sop`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(ctx),
        signal: controller.signal
      });
      if (!response.ok) {
        return { ok: false, code: 'upstream_failed', message: `cybermes responded ${response.status}` };
      }
      return { ok: true, value: (await response.json()) as { outputHash: string; hints: [] } };
    } catch (error) {
      const timedOut = (error as Error).name === 'AbortError';
      return {
        ok: false,
        code: timedOut ? 'timeout' : 'upstream_failed',
        message: timedOut ? 'cybermes timed out' : 'cybermes request failed'
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
