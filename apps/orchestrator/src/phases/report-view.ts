import type { Hint, VerifiedFinding } from '@pt/contracts';
import type { AuditEntry } from '@pt/contracts';

import { mergeCandidates } from '@pt/services';

export type ScannerCoverage = {
  status: 'ran' | 'failed' | 'disabled';
  candidates: number;
  confirmed: number;
};

export type ReportView = {
  findings: VerifiedFinding[];
  excluded: number;
  guidanceAvailable: boolean;
  scanners: Record<'strix' | 'artex', ScannerCoverage>;
};

export function reportView(
  findings: VerifiedFinding[],
  hints: Hint[],
  audit: AuditEntry[],
  statuses: Partial<Record<'strix' | 'artex', ScannerCoverage['status']>> = {}
): ReportView {
  const verified = findings.filter((finding) => finding.retest_status !== 'cannot-confirm');
  const merged = mergeCandidates(hints).merged;
  const verifiedHintIds = new Set(verified.flatMap((finding) => finding.hint_ids));
  const lastSop = audit.filter((entry) => entry.action.startsWith('sop.')).at(-1)?.action ?? null;
  const scanners = {
    strix: { status: statuses.strix ?? 'disabled', candidates: 0, confirmed: 0 },
    artex: { status: statuses.artex ?? 'disabled', candidates: 0, confirmed: 0 }
  };
  for (const candidate of merged) {
    const sources = candidate.sources ?? [candidate.source_package];
    if (sources.some((source) => source.startsWith('strix'))) scanners.strix.candidates += 1;
    if (sources.includes('artex-scan')) scanners.artex.candidates += 1;
    if (verifiedHintIds.has(candidate.hint_id)) {
      if (sources.some((source) => source.startsWith('strix'))) scanners.strix.confirmed += 1;
      if (sources.includes('artex-scan')) scanners.artex.confirmed += 1;
    }
  }
  return {
    findings: verified,
    excluded: merged.filter((candidate) => !verifiedHintIds.has(candidate.hint_id)).length,
    guidanceAvailable: lastSop === 'sop.start',
    scanners
  };
}
