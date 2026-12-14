import { spawn } from 'node:child_process';
import type { Hint } from '@pt/contracts';
import type { CallContext, Result, SopAdapter } from './types.js';

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout };

export class McpCybermes implements SopAdapter {
  constructor(
    private readonly command: string,
    private readonly args: string[] = []
  ) {}

  async sop(
    ctx: CallContext & { topic: string }
  ): Promise<Result<{ outputHash: string; hints: Hint[] }>> {
    const child = spawn(this.command, this.args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const pending = new Map<number, Pending>();
    let nextId = 1;
    let buffer = '';

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      let index = buffer.indexOf('\n');
      while (index >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (line) {
          try {
            const message = JSON.parse(line) as { id?: number; result?: unknown; error?: unknown };
            if (typeof message.id === 'number') {
              const waiter = pending.get(message.id);
              if (waiter) {
                pending.delete(message.id);
                clearTimeout(waiter.timer);
                if (message.error) waiter.reject(new Error('mcp_error'));
                else waiter.resolve(message.result);
              }
            }
          } catch {
            // ignore non-JSON diagnostics
          }
        }
        index = buffer.indexOf('\n');
      }
    });

    const rpc = (method: string, params: unknown): Promise<unknown> =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        const timer = setTimeout(() => {
          reject(new Error('timeout'));
          child.kill('SIGKILL');
        }, ctx.timeoutMs);
        pending.set(id, { resolve, reject, timer });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });

    try {
      await rpc('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'pt-orchestrator', version: '0.1.0' }
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
      const result = (await rpc('tools/call', {
        name: 'sop',
        arguments: { slug: ctx.slug, scopeHash: ctx.scopeHash, topic: ctx.topic }
      })) as { content?: { text?: string }[] };
      const text = result?.content?.[0]?.text;
      const payload = text ? (JSON.parse(text) as { hints?: Hint[] }) : { hints: [] };
      return { ok: true, value: { outputHash: '0'.repeat(64), hints: payload.hints ?? [] } };
    } catch (error) {
      const timedOut = (error as Error).message === 'timeout';
      return {
        ok: false,
        code: timedOut ? 'timeout' : 'upstream_failed',
        message: timedOut ? 'cybermes timed out' : 'cybermes MCP call failed'
      };
    } finally {
      for (const waiter of pending.values()) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error('closed'));
      }
      child.kill('SIGKILL');
    }
  }
}
