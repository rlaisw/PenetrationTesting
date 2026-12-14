import fs from 'node:fs';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const schemaDir = new URL('../schemas/', import.meta.url).pathname;

const load = (name: string): object =>
  JSON.parse(fs.readFileSync(path.join(schemaDir, `${name}.schema.json`), 'utf8'));

export const schemas = {
  scope: load('scope'),
  approval: load('approval'),
  phaseRun: load('phase-run'),
  hint: load('hint'),
  verifiedFinding: load('verified-finding'),
  auditEntry: load('audit-entry'),
  reportManifest: load('report-manifest'),
  problem: load('problem')
} as const;

export type SchemaName = keyof typeof schemas;

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

const validators = Object.fromEntries(
  Object.entries(schemas).map(([name, schema]) => [name, ajv.compile(schema)])
) as Record<SchemaName, ReturnType<typeof ajv.compile>>;

export type ValidationResult =
  | { ok: true }
  | { ok: false; errors: { field: string; message: string }[] };

export function validate(name: SchemaName, data: unknown): ValidationResult {
  const validator = validators[name];
  if (validator(data)) return { ok: true };
  const errors = (validator.errors ?? []).map((e) => ({
    field: e.instancePath.replace(/^\//, '').replace(/\//g, '.') || '(root)',
    message: e.message ?? 'invalid'
  }));
  return { ok: false, errors };
}
