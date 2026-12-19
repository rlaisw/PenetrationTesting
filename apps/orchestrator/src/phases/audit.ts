import { AppError } from '@pt/contracts';
import { appendAudit } from '@pt/store';

export function auditOrFail(
  dataRoot: string,
  slug: string,
  entry: Parameters<typeof appendAudit>[2]
): void {
  try {
    appendAudit(dataRoot, slug, entry);
  } catch {
    throw new AppError(503, 'audit_unavailable', 'Audit log is unavailable');
  }
}
