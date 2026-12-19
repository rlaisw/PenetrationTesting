import dns from 'node:dns/promises';
import { isIP } from 'node:net';
import { AppError } from '@pt/contracts';
import type { OrchestratorConfig } from '../config.js';
import { applyEgress } from './containers.js';

export async function resolveTargetIps(targets: string[]): Promise<string[]> {
  const ips = new Set<string>();
  for (const target of targets) {
    if (target.startsWith('*.')) {
      throw new AppError(400, 'invalid_payload', 'egress cannot be enforced for wildcard targets');
    }
    const [base, bits] = target.split('/');
    if (bits !== undefined && isIP(base) === 4) {
      ips.add(`${base}/${Number(bits)}`);
      continue;
    }
    if (isIP(target) === 4 || isIP(target) === 6) {
      ips.add(target);
      continue;
    }
    const resolved = await dns.lookup(target, { all: true, family: 4 });
    if (resolved.length === 0) {
      throw new AppError(400, 'invalid_payload', `cannot resolve scope target ${target}`);
    }
    for (const address of resolved) ips.add(address.address);
  }
  if (ips.size === 0) throw new AppError(400, 'invalid_payload', 'no resolvable scope targets');
  return [...ips];
}

export async function withEgress<T>(
  config: OrchestratorConfig,
  targets: string[],
  run: () => Promise<T>
): Promise<T> {
  if (config.egressMode === 'off') return run();
  const ips = await resolveTargetIps(targets);
  const llmIps = config.llmHost
    ? (await dns.lookup(config.llmHost, { all: true, family: 4 }).catch(() => [])).map((entry) => entry.address)
    : [];
  let cleanup: () => void;
  try {
    cleanup = applyEgress(ips, llmIps);
  } catch {
    throw new AppError(503, 'assessment_failed', 'Unable to apply egress restrictions');
  }
  try {
    return await run();
  } finally {
    cleanup();
  }
}
