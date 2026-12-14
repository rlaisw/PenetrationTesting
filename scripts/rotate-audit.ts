#!/usr/bin/env tsx
import fs from 'node:fs';
import path from 'node:path';
import { fileSha256 } from '@pt/store';

const cutoff = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 12, 1));
const cutoffMonth = cutoff.toISOString().slice(0, 7);

// Active workspace files keep their chain until the workspace goes a month without writes;
// retention is a minimum, so live files are never split (which would break hash continuity).
const dataRoot = process.argv[2] ?? './data';
const month = new Date().toISOString().slice(0, 7);

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name === 'audit.jsonl') out.push(full);
  }
  return out;
}

let archived = 0;
for (const file of walk(dataRoot)) {
  const stat = fs.statSync(file);
  const fileMonth = stat.mtime.toISOString().slice(0, 7);
  if (fileMonth >= month) continue;
  const dir = path.dirname(file);
  const archiveDir = path.join(dir, 'archive');
  fs.mkdirSync(archiveDir, { recursive: true, mode: 0o750 });
  const target = path.join(archiveDir, `${fileMonth}.jsonl`);
  fs.renameSync(file, target);
  fs.writeFileSync(`${target}.sha256`, `${fileSha256(target)}\n`, { mode: 0o440 });
  archived += 1;
  console.log(`archived ${file} -> ${target}`);
}
const archiveFiles: string[] = [];
for (const root of walk(dataRoot)) {
  if (!root.includes(`${path.sep}archive${path.sep}`)) continue;
  archiveFiles.push(root);
}
let purged = 0;
for (const file of archiveFiles) {
  if (!file.endsWith('.jsonl')) continue;
  const fileMonth = path.basename(file, '.jsonl');
  if (fileMonth >= cutoffMonth) continue;
  const attestation = path.join(path.dirname(file), 'retention.log');
  fs.appendFileSync(attestation, `${fileMonth} ${fileSha256(file)} ${file}\n`);
  fs.unlinkSync(file);
  const sidecar = `${file}.sha256`;
  if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
  purged += 1;
}
console.log(`archived ${archived} audit file(s) for months before ${month}; purged ${purged} archive(s) older than ${cutoffMonth}`);
