import path from 'node:path';
import { validate, type Hint } from '@pt/contracts';
import { listJson, readJson, writeJsonAtomic } from './fs.js';
import { workspaceDir } from './paths.js';

const laneBySource: Record<string, string> = {
  'strix-recon': 'recon',
  'strix-scan': 'scan',
  'artex-scan': 'scan-artex',
  cybermes: 'sop'
};

export function writeHint(dataRoot: string, hint: Hint): void {
  const result = validate('hint', hint);
  if (!result.ok) throw new Error(`invalid hint: ${result.errors[0]?.field}`);
  const lane = hint.lane ?? hint.phase;
  if (laneBySource[hint.source_package] !== lane) {
    throw new Error(`source ${hint.source_package} may not write ${lane} hints`);
  }
  const file = path.join(workspaceDir(dataRoot, hint.slug), 'hints', lane, `${hint.hint_id}.json`);
  writeJsonAtomic(file, hint);
}

export function listCandidates(dataRoot: string, slug: string): Hint[] {
  return [...listHints(dataRoot, slug, 'scan'), ...listLane(dataRoot, slug, 'scan-artex')];
}

function listLane(dataRoot: string, slug: string, lane: string): Hint[] {
  const dir = path.join(workspaceDir(dataRoot, slug), 'hints', lane);
  return listJson(dir).map((file) => readJson<Hint>(file));
}

export function listHints(dataRoot: string, slug: string, phase: Hint['phase']): Hint[] {
  const dir = path.join(workspaceDir(dataRoot, slug), 'hints', phase);
  return listJson(dir).map((file) => readJson<Hint>(file));
}
