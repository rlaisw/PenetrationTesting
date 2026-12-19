import { sha256 } from '@pt/contracts';
import type { Hint } from '@pt/contracts';

export type HintMapping = {
  package: 'cybermes' | 'strix';
  source_ref: string;
  parser: string;
  lane: 'hints/sop' | 'hints/recon' | 'hints/scan';
  hints: Hint[];
};

const allowed: Record<HintMapping['package'], HintMapping['lane'][]> = {
  cybermes: ['hints/sop'],
  strix: ['hints/recon', 'hints/scan']
};

export function validateHintMapping(mapping: HintMapping): { ok: boolean; outputHash: string } {
  if (!allowed[mapping.package].includes(mapping.lane)) {
    throw new Error(`${mapping.package} may not write ${mapping.lane}`);
  }
  for (const hint of mapping.hints) {
    if (!hint.target || !hint.title) throw new Error('hint is missing target or title');
  }
  return { ok: true, outputHash: sha256(mapping.hints) };
}
