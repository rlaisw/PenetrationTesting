import { sha256 } from '@pt/contracts';

export function deriveSlug(tenantId: string, subject: string): string {
  if (!tenantId || !subject) throw new Error('tenant and subject are required');
  return `u-${sha256(`${tenantId}|${subject}`).slice(0, 16)}`;
}
