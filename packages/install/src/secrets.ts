import type { InstallManifest } from './manifest.js';

export type SecretValues = Record<string, string>;

export function resolveSecretRefs(
  manifest: InstallManifest,
  env: NodeJS.ProcessEnv = process.env
): SecretValues {
  const out: SecretValues = {};
  for (const component of manifest.components) {
    for (const ref of component.secret_refs) {
      const value = env[ref];
      if (!value) throw new Error(`missing secret ${ref} for ${component.name}`);
      out[ref] = value;
    }
  }
  return out;
}

export function redact(value: string): string {
  return value
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/g, '$1<redacted>')
    .replace(/([A-Za-z0-9_]*(?:TOKEN|KEY|PASSWORD)[A-Za-z0-9_]*=)[^\s]+/gi, '$1<redacted>');
}
