import { spawn } from 'node:child_process';
import type { Hint } from '@pt/contracts';
import type { CallContext, Result, SopAdapter } from './types.js';

const ALLOWLIST = /skill|knowledge|playbook|search|lookup|sop|reference|hint/i;
const DENYLIST = /exec|shell|scan|http|report|record|bash|network|run/i;

type Tool = { name: string; description?: string };
type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
};

type Rpc = (method: string, params: unknown) => Promise<unknown>;

async function mcpSession<T>(
  command: string,
  args: string[],
  timeoutMs: number,
  work: (rpc: Rpc, tools: Tool[]) => Promise<T>
): Promise<Result<T>> {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  const pending = new Map<number, Pending>();
  let nextId = 1;
  let buffer = '';

  const failPending = (): void => {
    for (const waiter of pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error('closed'));
    }
    pending.clear();
  };

  child.on('error', failPending);
  child.on('exit', failPending);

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
          // ignore diagnostics on stdout
        }
      }
      index = buffer.indexOf('\n');
    }
  });

  const rpc: Rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        reject(new Error('timeout'));
        child.kill('SIGKILL');
      }, timeoutMs);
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
    const listed = (await rpc('tools/list', {})) as { tools?: Tool[] };
    const tools = listed.tools ?? [];
    return { ok: true, value: await work(rpc, tools) };
  } catch (error) {
    const message = (error as Error).message;
    if (message === 'timeout') return { ok: false, code: 'timeout', message: 'cybermes timed out' };
    if (message === 'tool_not_allowed') {
      return { ok: false, code: 'tool_not_allowed', message: 'cybermes tool outside knowledge allowlist' };
    }
    return { ok: false, code: 'guidance_unavailable', message: 'cybermes MCP call failed' };
  } finally {
    for (const waiter of pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error('closed'));
    }
    child.kill('SIGKILL');
  }
}

export function isToolAllowed(name: string): boolean {
  return ALLOWLIST.test(name) && !DENYLIST.test(name);
}

export function allowlistedTools(tools: Tool[]): Tool[] {
  return tools.filter((tool) => isToolAllowed(tool.name));
}

export class McpCybermes implements SopAdapter {
  constructor(
    private readonly command: string,
    private readonly args: string[] = [],
    private readonly preferredTool = process.env.CYBERMES_TOOL ?? 'sop'
  ) {}

  async probe(timeoutMs = 5000): Promise<Result<{ tools: string[] }>> {
    return mcpSession(this.command, this.args, timeoutMs, async (_rpc, tools) => ({
      tools: allowlistedTools(tools).map((tool) => tool.name)
    }));
  }

  async sop(
    ctx: CallContext & { topic: string }
  ): Promise<Result<{ outputHash: string; hints: Hint[] }>> {
    return mcpSession(this.command, this.args, ctx.timeoutMs, async (rpc, tools) => {
      const selectedTool = tools.find((tool) => tool.name === this.preferredTool);
      if (selectedTool && !isToolAllowed(selectedTool.name)) {
        throw new Error('tool_not_allowed');
      }
      const allowed = allowlistedTools(tools);
      const selected = selectedTool ?? allowed[0] ?? null;
      if (!selected) throw new Error('tool_not_allowed');
      const result = (await rpc('tools/call', {
        name: selected.name,
        arguments: { query: ctx.topic, scope: ctx.slug }
      })) as { content?: { text?: string }[]; hints?: Hint[] };
      const text = result?.content?.[0]?.text;
      const payload = text ? (JSON.parse(text) as { hints?: Hint[] }) : { hints: result?.hints };
      return { outputHash: '0'.repeat(64), hints: payload.hints ?? [] };
    });
  }
}
