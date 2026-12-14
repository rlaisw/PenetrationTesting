import path from 'node:path';
import { validate, type SchemaName } from '@pt/contracts';
import { listJson, readJson, writeJsonAtomic } from './fs.js';
import { workspaceDir } from './paths.js';

type Doc = Record<string, unknown> & { [key: string]: unknown };

function schemaValid(schema: SchemaName, doc: unknown): void {
  const result = validate(schema, doc);
  if (!result.ok) {
    throw new Error(`invalid ${schema}: ${result.errors.map((e) => e.field).join(', ')}`);
  }
}

class JsonRepo {
  constructor(
    private readonly dataRoot: string,
    private readonly dir: string,
    private readonly schema: SchemaName,
    private readonly idField: string
  ) {}

  private dirPath(slug: string): string {
    return path.join(workspaceDir(this.dataRoot, slug), this.dir);
  }

  private filePath(slug: string, id: string): string {
    return path.join(this.dirPath(slug), `${id}.json`);
  }

  save(slug: string, doc: Doc): void {
    schemaValid(this.schema, doc);
    writeJsonAtomic(this.filePath(slug, String(doc[this.idField])), doc);
  }

  get<T>(slug: string, id: string): T | null {
    const file = this.filePath(slug, id);
    try {
      return readJson<T>(file);
    } catch {
      return null;
    }
  }

  list<T>(slug: string): T[] {
    return listJson(this.dirPath(slug)).map((file) => readJson<T>(file));
  }
}

export class ScopeRepo extends JsonRepo {
  constructor(dataRoot: string) {
    super(dataRoot, 'scope', 'scope', 'scope_id');
  }

  current<T extends { version: number }>(slug: string): T | null {
    const versions = this.list<T>(slug).sort((a, b) => b.version - a.version);
    return versions[0] ?? null;
  }
}

export class ApprovalRepo extends JsonRepo {
  constructor(dataRoot: string) {
    super(dataRoot, 'approvals', 'approval', 'approval_id');
  }
}

export class PhaseRepo extends JsonRepo {
  constructor(dataRoot: string) {
    super(dataRoot, 'phases', 'phaseRun', 'phase_run_id');
  }
}

export class VerifiedRepo extends JsonRepo {
  constructor(dataRoot: string) {
    super(dataRoot, 'verified', 'verifiedFinding', 'finding_id');
  }
}
