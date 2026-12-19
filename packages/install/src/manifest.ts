import fs from 'node:fs';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const schemaDir = new URL('../schemas/', import.meta.url).pathname;
const load = (name: string): object =>
  JSON.parse(fs.readFileSync(path.join(schemaDir, `${name}.schema.json`), 'utf8'));

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

const validators = {
  manifest: ajv.compile(load('installation-manifest')),
  readiness: ajv.compile(load('readiness')),
  egress: ajv.compile(load('egress-plan'))
};

export type Validation = { ok: true } | { ok: false; errors: string[] };

function validate(name: keyof typeof validators, doc: unknown): Validation {
  const validator = validators[name];
  if (validator(doc)) return { ok: true };
  return {
    ok: false,
    errors: (validator.errors ?? []).map(
      (error) => `${error.instancePath || '(root)'} ${error.message ?? 'invalid'}`
    )
  };
}

export type ComponentName = 'cybermes' | 'strix' | 'artex';

export type ComponentPin = {
  name: ComponentName;
  source: string;
  revision: string;
  version: string;
  checksum?: string | null;
  image_digest?: string | null;
  license: string;
  transports: string[];
  ports: string[];
  lanes: string[];
  secret_refs: string[];
};

export type InstallManifest = {
  manifest_id: string;
  created_at: string;
  operator: string;
  status: 'draft' | 'approved' | 'installed' | 'verified';
  components: ComponentPin[];
};

const FLOATING = /^(latest|main|master|head|dev)($|[-_.])/i;

export function checkPins(manifest: InstallManifest): Validation {
  const errors: string[] = [];
  const schema = validate('manifest', manifest);
  if (!schema.ok) return schema;
  const names = new Set(manifest.components.map((component) => component.name));
  for (const required of ['cybermes', 'strix', 'artex'] as const) {
    if (!names.has(required)) errors.push(`missing component ${required}`);
  }
  for (const component of manifest.components) {
    if (FLOATING.test(component.revision)) {
      errors.push(`${component.name} uses a floating revision`);
    }
    if (component.name === 'artex' && (!component.image_digest || /^sha256:0{64}$/.test(component.image_digest))) {
      errors.push('artex requires a real image digest');
    }
    if (component.version.length === 0) errors.push(`${component.name} lacks a version`);
  }
  return errors.length ? { ok: false, errors } : { ok: true };
}

export function loadManifest(file: string): InstallManifest {
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8')) as InstallManifest;
  const check = checkPins(manifest);
  if (!check.ok) throw new Error(`invalid manifest: ${check.errors.join('; ')}`);
  return manifest;
}

export { validate };
