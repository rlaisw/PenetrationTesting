import type { Scope } from '@pt/contracts';

export type Decision = { allow: true } | { allow: false; reason: string };

const HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;

export function normalizeTarget(raw: string): string {
  const value = raw.trim().toLowerCase().replace(/\.$/, '');
  if (value.length === 0 || value.length > 253) throw new Error('invalid target');
  if (value.startsWith('*.')) {
    const rest = value.slice(2);
    if (!HOST_RE.test(rest)) throw new Error('invalid wildcard target');
    return `*.${rest}`;
  }
  if (value.includes('/')) {
    const [ip, bits] = value.split('/');
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || Number(bits) < 0 || Number(bits) > 32) {
      throw new Error('invalid cidr');
    }
    return `${ip}/${Number(bits)}`;
  }
  if (value.includes(':')) return value;
  if (!HOST_RE.test(value)) throw new Error('invalid host');
  return value;
}

function ipToInt(ip: string): number {
  return ip.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function inCidr(ip: string, cidr: string): boolean {
  const [base, bitsRaw] = cidr.split('/');
  const bits = Number(bitsRaw);
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipToInt(ip) & mask) === (ipToInt(base) & mask);
}

export function hintHost(raw: string): string {
  const value = raw.trim();
  if (value === '') throw new Error('invalid target');
  if (value.includes('://')) return normalizeTarget(new URL(value).hostname);
  if (value.startsWith('*.') || value.includes('/')) return normalizeTarget(value);
  try {
    return normalizeTarget(new URL(`http://${value}`).hostname);
  } catch {
    return normalizeTarget(value);
  }
}

export function targetAllowed(scope: Scope, rawTarget: string): boolean {
  const target = normalizeTarget(rawTarget);
  const exclusions = scope.exclusions.map((e) => e.toLowerCase());
  if (exclusions.some((e) => e === target || (target.includes('.') && target.endsWith(`.${e}`)))) {
    return false;
  }
  return scope.targets.some((raw) => {
    const allowed = normalizeTarget(raw);
    if (allowed.startsWith('*.')) {
      const suffix = allowed.slice(1);
      return target.endsWith(suffix) && target !== allowed.slice(2);
    }
    if (allowed.includes('/')) return inCidr(target, allowed);
    return allowed === target;
  });
}

export function checkTargets(scope: Scope, targets: string[]): Decision {
  if (targets.length === 0) return { allow: false, reason: 'scope_empty' };
  for (const target of targets) {
    try {
      if (!targetAllowed(scope, target)) return { allow: false, reason: 'out_of_scope' };
    } catch {
      return { allow: false, reason: 'invalid_target' };
    }
  }
  return { allow: true };
}
