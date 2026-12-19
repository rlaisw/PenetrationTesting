import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildEgressPlan } from '@pt/egress';

export type RunSpec = {
  image: string;
  containerName: string;
  mounts: { host: string; container: string; mode: 'ro' | 'rw' }[];
  network: string;
  command?: string[];
};

export function dockerRunArgs(spec: RunSpec): string[] {
  const args = ['run', '--rm', '--name', spec.containerName, '--network', spec.network];
  for (const mount of spec.mounts) {
    args.push('-v', `${mount.host}:${mount.container}:${mount.mode}`);
  }
  args.push(spec.image);
  if (spec.command) args.push(...spec.command);
  return args;
}

export function applyEgress(allowedIps: string[], allowedLlmIps: string[] = []): () => void {
  const plan = buildEgressPlan({ allowedIps, allowedLlmIps });
  for (const command of plan.apply) {
    const result = spawnSync('sh', ['-c', command], { encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`egress rule failed: ${command}`);
  }
  return () => {
    for (const command of plan.cleanup) spawnSync('sh', ['-c', command]);
  };
}

export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true, mode: 0o750 });
  path.resolve(dir);
}
