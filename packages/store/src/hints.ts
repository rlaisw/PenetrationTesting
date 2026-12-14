import path from 'node:path';
import { validate, type Hint } from '@pt/contracts';
import { listJson, readJson, writeJsonAtomic } from './fs.js';
import { workspaceDir } from './paths.js';

const laneSource: Record<Hint['phase'], Hint['source_package']> = {
  recon: 'strix-recon',
  scan: 'strix-scan',
  sop: 'cybermes'
};

export function writeHint(dataRoot: string, hint: Hint): void {
  const result = validate('hint', hint);
  if (!result.ok) throw new Error(`invalid hint: ${result.errors[0]?.field}`);
  if (laneSource[hint.phase] !== hint.source_package) {
    throw new Error(`source ${hint.source_package} may not write ${hint.phase} hints`);
  }
  const file = path.join(workspaceDir(dataRoot, hint.slug), 'hints', hint.phase, `${hint.hint_id}.json`);
  writeJsonAtomic(file, hint);
}

export function listHints(dataRoot: string, slug: string, phase: Hint['phase']): Hint[] {
  const dir = path.join(workspaceDir(dataRoot, slug), 'hints', phase);
  return listJson(dir).map((file) => readJson<Hint>(file));
}
