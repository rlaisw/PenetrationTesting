import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { loadManifest } from '@pt/install';
import { redact, resolveSecretRefs } from '@pt/install';

const manifest = loadManifest(path.resolve('install/manifest.example.json'));

describe('secrets', () => {
  it('resolves only referenced secrets', () => {
    const values = resolveSecretRefs(manifest, {
      STRIX_LLM: 'provider/model',
      LLM_API_KEY: 'k',
      ARTEX_TOKEN: 't'
    });
    expect(values).toEqual({ STRIX_LLM: 'provider/model', LLM_API_KEY: 'k', ARTEX_TOKEN: 't' });
  });

  it('fails on a missing reference and redacts values', () => {
    expect(() => resolveSecretRefs(manifest, {})).toThrow(/missing secret/);
    expect(redact('Authorization: Bearer abc.def')).toContain('<redacted>');
    expect(redact('ARTEX_TOKEN=secret')).toContain('<redacted>');
  });
});
