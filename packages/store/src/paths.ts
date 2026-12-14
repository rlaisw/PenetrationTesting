import fs from 'node:fs';
import path from 'node:path';

export const SLUG_RE = /^u-[a-f0-9]{16}$/;

export function assertSlug(slug: string): void {
  if (!SLUG_RE.test(slug)) throw new Error('invalid workspace slug');
}

export function workspaceDir(dataRoot: string, slug: string): string {
  assertSlug(slug);
  return path.resolve(dataRoot, slug);
}

export function resolveArtifact(dataRoot: string, slug: string, rel: string): string {
  const base = workspaceDir(dataRoot, slug);
  const target = path.resolve(base, rel);
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw new Error('path escapes workspace');
  }
  let probe = target;
  while (!fs.existsSync(probe) && probe !== base) probe = path.dirname(probe);
  const realBase = fs.realpathSync(base);
  const realProbe = fs.realpathSync(probe);
  if (realProbe !== realBase && !realProbe.startsWith(realBase + path.sep)) {
    throw new Error('symlink escapes workspace');
  }
  return target;
}

export function ensureWorkspace(dataRoot: string, slug: string): string {
  const dir = workspaceDir(dataRoot, slug);
  for (const sub of [
    'scope',
    'approvals',
    'phases',
    'hints/recon',
    'hints/scan',
    'hints/sop',
    'verified',
    'drafts',
    'reports',
    'audit'
  ]) {
    fs.mkdirSync(path.join(dir, sub), { recursive: true, mode: 0o750 });
  }
  return dir;
}
