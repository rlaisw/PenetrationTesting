import type { CallContext, ReconAdapter, Result, ScanAdapter } from './types.js';

async function call<T>(url: string, body: unknown, timeoutMs: number): Promise<Result<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    if (!response.ok) {
      return { ok: false, code: 'upstream_failed', message: `strix responded ${response.status}` };
    }
    return { ok: true, value: (await response.json()) as T };
  } catch (error) {
    const timedOut = (error as Error).name === 'AbortError';
    return {
      ok: false,
      code: timedOut ? 'timeout' : 'upstream_failed',
      message: timedOut ? 'strix timed out' : 'strix request failed'
    };
  } finally {
    clearTimeout(timer);
  }
}

export class HttpStrix implements ReconAdapter, ScanAdapter {
  constructor(private readonly baseUrl: string) {}

  recon(ctx: CallContext & { targets: string[] }) {
    return call<{ assetsManifestPath: string; outputHash: string; hints: [] }>(
      `${this.baseUrl}/recon`,
      ctx,
      ctx.timeoutMs
    );
  }

  scan(ctx: CallContext & { assetsManifestPath: string }) {
    return call<{ outputHash: string; hints: [] }>(`${this.baseUrl}/scan`, ctx, ctx.timeoutMs);
  }
}
