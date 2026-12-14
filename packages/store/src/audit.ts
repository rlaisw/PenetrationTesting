import fs from 'node:fs';
import path from 'node:path';
import { AppError, sha256, validate, type AuditEntry } from '@pt/contracts';
import { appendLineFsync, listJson, readLines } from './fs.js';
import { workspaceDir } from './paths.js';

type NewEntry = Omit<AuditEntry, 'seq' | 'prev_hash' | 'entry_hash'>;

function sleep(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function withFileLock(file: string): () => void {
  const lock = `${file}.lock`;
  for (let attempt = 0; attempt < 600; attempt += 1) {
    try {
      fs.mkdirSync(lock);
      return () => {
        try {
          fs.rmdirSync(lock);
        } catch {
          // already released
        }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      try {
        const stat = fs.statSync(lock);
        if (Date.now() - stat.mtimeMs > 10_000) {
          fs.rmdirSync(lock);
          continue;
        }
      } catch {
        // lock disappeared; retry
      }
      sleep(10);
    }
  }
  throw new Error('timed out waiting for the audit lock');
}

function loadTail(file: string): { seq: number; hash: string } {
  const lines = readLines(file);
  const last = lines.at(-1);
  if (!last) return { seq: 0, hash: '0'.repeat(64) };
  const parsed = JSON.parse(last) as AuditEntry;
  return { seq: parsed.seq, hash: parsed.entry_hash };
}

export function auditFilePath(dataRoot: string, slug: string): string {
  return slug === '_system'
    ? path.join(dataRoot, '_system', 'audit.jsonl')
    : path.join(workspaceDir(dataRoot, slug), 'audit', 'audit.jsonl');
}

// shortcut: one fsync per entry (~30ms on WSL ext4); batch when audit throughput matters
export function appendAudit(dataRoot: string, slug: string, entry: NewEntry): AuditEntry {
  const file = auditFilePath(dataRoot, slug);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o750 });
  const release = withFileLock(file);
  try {
    const tail = loadTail(file);
    const body = { ...entry, seq: tail.seq + 1, prev_hash: tail.hash };
    const full = { ...body, entry_hash: sha256(body) } as AuditEntry;
    const result = validate('auditEntry', full);
    if (!result.ok) {
      throw new Error(`invalid audit entry: ${result.errors.map((e) => e.field).join(', ')}`);
    }
    appendLineFsync(file, JSON.stringify(full));
    return full;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('invalid audit entry')) throw error;
    throw new AppError(503, 'audit_unavailable', 'Audit log is unavailable; action not executed');
  } finally {
    release();
  }
}

export type AuditCheck = { ok: boolean; errors: string[]; entries: number };

export function verifyAuditFile(file: string): AuditCheck {
  const errors: string[] = [];
  let prev = '0'.repeat(64);
  let expectedSeq = 1;
  let entries = 0;
  for (const line of readLines(file)) {
    let entry: AuditEntry;
    try {
      entry = JSON.parse(line) as AuditEntry;
    } catch {
      errors.push(`unparsable entry at seq ${expectedSeq}`);
      continue;
    }
    entries += 1;
    if (entry.seq !== expectedSeq) errors.push(`seq mismatch at ${expectedSeq}`);
    if (entry.prev_hash !== prev) errors.push(`prev_hash mismatch at seq ${entry.seq}`);
    const { entry_hash, ...body } = entry;
    if (sha256(body) !== entry_hash) errors.push(`entry_hash mismatch at seq ${entry.seq}`);
    prev = entry.entry_hash;
    expectedSeq += 1;
  }
  return { ok: errors.length === 0, errors, entries };
}

export function verifyWorkspaceAudit(dataRoot: string, slug: string): AuditCheck {
  return verifyAuditFile(auditFilePath(dataRoot, slug));
}

export function listAudit(dataRoot: string, slug: string): AuditEntry[] {
  return readLines(auditFilePath(dataRoot, slug)).map((l) => JSON.parse(l));
}

export function hasWorkspace(slug: string): boolean {
  return /^u-[a-f0-9]{16}$/.test(slug);
}

export { listJson };
