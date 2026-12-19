import fs from 'node:fs';
import { spawn } from 'node:child_process';
import dns from 'node:dns/promises';
import { McpCybermes } from '@pt/services';
import { buildReadiness, type ReadinessCheck, type ReadinessReport } from './readiness.js';

export type ProbeConfig = {
  cybermesCommand: string;
  strixCommand: string;
  artexUrl: string;
  artexToken: string;
  egressMode: 'off' | 'nft';
  egressBridge: string;
  llmKey: string;
  allowEgressOff: boolean;
  artExImage: string;
  artExDigest: string;
};

function run(command: string, args: string[], timeoutMs = 5000): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (out += chunk));
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, out });
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve({ code: 1, out: 'spawn failed' });
    });
  });
}

export async function probeCybermes(command: string): Promise<ReadinessCheck[]> {
  if (!command) {
    return [{ component: 'cybermes', check: 'transport', status: 'fail', detail: 'CYBERMES_MCP_COMMAND missing' }];
  }
  if (!fs.existsSync(command.split(/\s+/)[0])) {
    return [{ component: 'cybermes', check: 'reachability', status: 'fail', detail: 'binary not found' }];
  }
  const args = command.split(/\s+/).slice(1);
  const result = await new McpCybermes(command.split(/\s+/)[0], args).probe();
  if (!result.ok) {
    return [{ component: 'cybermes', check: 'transport', status: 'fail', detail: result.message }];
  }
  return [
    {
      component: 'cybermes',
      check: 'tool-allowlist',
      status: result.value.tools.length ? 'pass' : 'fail',
      detail: `${result.value.tools.length} knowledge tool(s)`
    }
  ];
}

export async function probeStrix(command: string): Promise<ReadinessCheck[]> {
  const result = await run(command, ['--version']);
  return [
    {
      component: 'strix',
      check: 'version',
      status: result.code === 0 ? 'pass' : 'fail',
      detail: result.code === 0 ? result.out.trim().slice(0, 80) : 'strix --version failed'
    }
  ];
}

export async function probeArtex(url: string, token: string, llmKey: string, image: string, expectedDigest: string): Promise<ReadinessCheck[]> {
  const checks: ReadinessCheck[] = [];
  try {
    const health = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(5000) });
    checks.push({
      component: 'artex',
      check: 'reachability',
      status: health.ok ? 'pass' : 'fail',
      detail: `health ${health.status}`
    });
  } catch {
    checks.push({ component: 'artex', check: 'reachability', status: 'fail', detail: 'unreachable' });
  }
  const host = new URL(url).hostname;
  checks.push({
    component: 'artex',
    check: 'loopback',
    status: host === '127.0.0.1' || host === 'localhost' ? 'pass' : 'fail',
    detail: `bound host ${host}`
  });
  checks.push({
    component: 'artex',
    check: 'token',
    status: token ? 'pass' : 'fail',
    detail: token ? 'service token present' : 'ARTEX_TOKEN missing'
  });
  if (token) {
    try {
      const authed = await fetch(`${url}/api/tasks`, {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000)
      });
      checks.push({
        component: 'artex',
        check: 'transport',
        status: authed.ok ? 'pass' : 'fail',
        detail: authed.ok ? 'authenticated API call' : `auth call ${authed.status}`
      });
      try {
        const findings = await fetch(`${url}/api/exploration/findings?task=0`, {
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(5000)
        });
        const capable = findings.status < 500 && findings.status !== 401 && findings.status !== 403;
        checks.push({
          component: 'artex',
          check: 'verification',
          status: capable ? 'pass' : 'fail',
          detail: `findings export ${findings.status}`
        });
      } catch {
        checks.push({
          component: 'artex',
          check: 'verification',
          status: 'fail',
          detail: 'findings export unreachable'
        });
      }
      try {
        const settings = await fetch(`${url}/api/settings`, {
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(5000)
        });
        const payload = settings.ok
          ? ((await settings.json().catch(() => null)) as {
              traffic_capture?: boolean;
              agent_traffic_binding?: boolean;
            } | null)
          : null;
        const captureOk =
          settings.ok &&
          payload?.traffic_capture === true &&
          payload?.agent_traffic_binding === true;
        checks.push({
          component: 'artex',
          check: 'capture',
          status: captureOk ? 'pass' : 'fail',
          detail: settings.ok
            ? `traffic_capture=${payload?.traffic_capture} agent_traffic_binding=${payload?.agent_traffic_binding}`
            : `settings ${settings.status}`
        });
      } catch {
        checks.push({
          component: 'artex',
          check: 'capture',
          status: 'fail',
          detail: 'settings endpoint unreachable'
        });
      }
    } catch {
      checks.push({ component: 'artex', check: 'transport', status: 'fail', detail: 'auth call failed' });
    }
  }
  checks.push({
    component: 'artex',
    check: 'llm-key',
    status: llmKey ? 'pass' : 'fail',
    detail: llmKey ? 'LLM key present' : 'LLM_API_KEY/OPENAI_API_KEY missing'
  });
  if (image && expectedDigest) {
    const inspected = await run('docker', ['inspect', image, '--format', '{{.Id}}']);
    checks.push({
      component: 'artex',
      check: 'version',
      status: inspected.code === 0 && inspected.out.trim() === expectedDigest ? 'pass' : 'fail',
      detail: inspected.code === 0 ? 'image digest match' : 'image digest check failed'
    });
  }
  return checks;
}

export async function probeEgress(
  mode: 'off' | 'nft',
  bridge: string,
  allowOff = false
): Promise<ReadinessCheck[]> {
  if (mode === 'off') {
    return [
      {
        component: 'egress',
        check: 'ruleset',
        status: allowOff ? 'skip' : 'fail',
        detail: allowOff ? 'EGRESS_MODE=off (explicit deferral)' : 'EGRESS_MODE=off; set nft or ALLOW_EGRESS_OFF=1'
      }
    ];
  }
  const result = await run('ip', ['link', 'show', bridge]);
  return [
    {
      component: 'egress',
      check: 'ruleset',
      status: result.code === 0 ? 'pass' : 'fail',
      detail: result.code === 0 ? `bridge ${bridge} present` : `bridge ${bridge} missing`
    }
  ];
}

export async function resolveLlmIps(host: string): Promise<string[]> {
  if (!host) return [];
  const resolved = await dns.lookup(host, { all: true, family: 4 }).catch(() => []);
  return resolved.map((entry) => entry.address);
}

export async function collectReadiness(config: ProbeConfig): Promise<ReadinessReport> {
  const checks = [
    ...(await probeCybermes(config.cybermesCommand)),
    ...(await probeStrix(config.strixCommand)),
    ...(await probeArtex(
      config.artexUrl,
      config.artexToken,
      config.llmKey,
      config.artExImage,
      config.artExDigest
    )),
    ...(await probeEgress(config.egressMode, config.egressBridge, config.allowEgressOff))
  ];
  return buildReadiness(checks);
}
