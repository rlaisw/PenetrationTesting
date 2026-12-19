import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { sha256 } from '@pt/contracts';
import type { Hint } from '@pt/contracts';
import type { CallContext, ReconAdapter, Result, ScanAdapter } from './types.js';

export type CliStrixOptions = {
  command: string;
  prefixArgs?: string[];
  cwd: string;
  llm?: string;
  apiKey?: string;
  instruction?: string;
  scanMode?: 'quick' | 'standard' | 'deep';
  maxTurns?: number;
  timeoutMs?: number;
};

type Vulnerability = {
  title?: string;
  name?: string;
  description?: string;
  severity?: string;
  target?: string;
  host?: string;
  url?: string;
  evidence?: string;
};

function targetHost(value: string): string {
  if (value.includes('://')) {
    try {
      return new URL(value).hostname;
    } catch {
      return value;
    }
  }
  // host:port from Strix (e.g. 10.161.141.214:1515); keep raw IPv6 as-is.
  const hostPort = /^([^:]+):(\d{1,5})$/.exec(value);
  if (hostPort) return hostPort[1];
  return value;
}

function mapHint(
  vulnerability: Vulnerability,
  ctx: CallContext,
  phase: 'recon' | 'scan',
  runDir: string,
  index: number
): Hint {
  const target = targetHost(vulnerability.target ?? vulnerability.host ?? vulnerability.url ?? '');
  return {
    hint_id: randomUUID(),
    phase,
    slug: ctx.slug,
    scope_hash: ctx.scopeHash,
    target,
    source_package: phase === 'recon' ? 'strix-recon' : 'strix-scan',
    title: (vulnerability.title ?? vulnerability.name ?? `Strix finding ${index + 1}`).slice(0, 200),
    evidence_ref: vulnerability.evidence ?? path.join(runDir, 'vulnerabilities.json'),
    detail: {
      description: vulnerability.description ?? '',
      severity: vulnerability.severity ?? 'info'
    },
    created_at: new Date().toISOString()
  };
}

export class CliStrix implements ReconAdapter, ScanAdapter {
  constructor(private readonly opts: CliStrixOptions) {}

  private async invoke(
    targets: string[],
    ctx: CallContext,
    phase: 'recon' | 'scan'
  ): Promise<Result<{ hints: Hint[]; outputHash: string; runDir: string }>> {
    fs.mkdirSync(ctx.outDir, { recursive: true });
    const targetsFile = path.join(ctx.outDir, `${phase}-targets.txt`);
    fs.writeFileSync(targetsFile, targets.join('\n'));
    const started = Date.now();
    const args = [
      ...(this.opts.prefixArgs ?? []),
      '-n',
      '--target-list',
      targetsFile,
      ...(this.opts.scanMode ? ['--scan-mode', this.opts.scanMode] : []),
      ...(this.opts.maxTurns ? ['--max-turns', String(this.opts.maxTurns)] : []),
      ...(this.opts.instruction ? ['--instruction', this.opts.instruction] : [])
    ];
    const child = spawn(this.opts.command, args, {
      cwd: this.opts.cwd,
      env: {
        ...process.env,
        ...(this.opts.llm ? { STRIX_LLM: this.opts.llm } : {}),
        ...(this.opts.apiKey ? { LLM_API_KEY: this.opts.apiKey } : {})
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    const timeout = this.opts.timeoutMs ?? ctx.timeoutMs;
    const timedOut = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve(true);
      }, timeout);
      child.on('exit', () => {
        clearTimeout(timer);
        resolve(false);
      });
      child.on('error', () => {
        clearTimeout(timer);
        resolve(false);
      });
    });
    if (timedOut) return { ok: false, code: 'timeout', message: 'strix timed out' };
    // Strix exits non-zero when it finds vulnerabilities; a valid run directory is
    // the success signal, not the exit code.
    const runsDir = path.join(this.opts.cwd, 'strix_runs');
    if (!fs.existsSync(runsDir)) {
      return {
        ok: false,
        code: 'upstream_failed',
        message: `strix exited ${child.exitCode} without a run directory: ${output.slice(-300)}`
      };
    }
    const candidates = fs
      .readdirSync(runsDir)
      .map((name) => path.join(runsDir, name))
      .filter((dir) => fs.statSync(dir).isDirectory())
      .filter((dir) => fs.statSync(dir).mtimeMs >= started - 1000)
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    const runDir = candidates[0];
    if (!runDir) return { ok: false, code: 'invalid_output', message: 'no fresh strix run' };
    const findingsFile = path.join(runDir, 'vulnerabilities.json');
    const sarifFile = path.join(runDir, 'findings.sarif');
    let list: Vulnerability[] = [];
    if (fs.existsSync(findingsFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(findingsFile, 'utf8')) as
          | Vulnerability[]
          | { vulnerabilities?: Vulnerability[] };
        list = Array.isArray(parsed) ? parsed : (parsed.vulnerabilities ?? []);
      } catch {
        return { ok: false, code: 'invalid_output', message: 'malformed vulnerabilities.json' };
      }
    } else if (fs.existsSync(sarifFile)) {
      try {
        const sarif = JSON.parse(fs.readFileSync(sarifFile, 'utf8')) as {
          runs?: { results?: { ruleId?: string; level?: string; message?: { text?: string }; locations?: { physicalLocation?: { artifactLocation?: { uri?: string } } }[] }[] }[];
        };
        const results = (sarif.runs ?? []).flatMap((run) => run.results ?? []);
        list = results.map((result) => ({
          title: result.ruleId,
          description: result.message?.text,
          severity: result.level === 'error' ? 'high' : result.level === 'warning' ? 'medium' : 'info',
          target: result.locations?.[0]?.physicalLocation?.artifactLocation?.uri ?? targets[0]
        }));
      } catch {
        return { ok: false, code: 'invalid_output', message: 'malformed findings.sarif' };
      }
    } else {
      return { ok: false, code: 'invalid_output', message: 'no vulnerabilities.json or findings.sarif' };
    }
    const hints = list.map((vulnerability, index) =>
      mapHint(vulnerability, ctx, phase, runDir, index)
    );
    return {
      ok: true,
      value: { hints, outputHash: sha256(hints), runDir }
    };
  }

  async recon(
    ctx: CallContext & { targets: string[] }
  ): Promise<Result<{ assetsManifestPath: string; outputHash: string; hints: Hint[] }>> {
    const result = await this.invoke(ctx.targets, ctx, 'recon');
    if (!result.ok) return result;
    const assetsManifestPath = path.join(ctx.outDir, 'assets.json');
    fs.writeFileSync(assetsManifestPath, JSON.stringify({ targets: ctx.targets }, null, 2));
    return {
      ok: true,
      value: {
        assetsManifestPath,
        outputHash: result.value.outputHash,
        hints: result.value.hints
      }
    };
  }

  async scan(
    ctx: CallContext & { assetsManifestPath: string }
  ): Promise<Result<{ outputHash: string; hints: Hint[] }>> {
    let targets: string[] = [];
    try {
      targets = (JSON.parse(fs.readFileSync(ctx.assetsManifestPath, 'utf8')) as { targets?: string[] })
        .targets ?? [];
    } catch {
      return { ok: false, code: 'invalid_output', message: 'recon assets manifest unreadable' };
    }
    const result = await this.invoke(targets, ctx, 'scan');
    if (!result.ok) return result;
    return { ok: true, value: { outputHash: result.value.outputHash, hints: result.value.hints } };
  }
}
