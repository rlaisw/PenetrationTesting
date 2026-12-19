import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { checkPins, loadManifest, type InstallManifest } from '@pt/install';

const example = path.resolve('install/manifest.example.json');

describe('installation manifest', () => {
  it('loads the pinned example', () => {
    const manifest = loadManifest(example);
    expect(manifest.components.map((component) => component.name).sort()).toEqual([
      'artex',
      'cybermes',
      'strix'
    ]);
  });

  it('rejects floating revisions and missing ARTEX digest', () => {
    const manifest = JSON.parse(
      JSON.stringify(loadManifest(example))
    ) as unknown as InstallManifest;
    manifest.components[0].revision = 'latest-main';
    manifest.components[2].image_digest = null;
    const check = checkPins(manifest);
    expect(check.ok).toBe(false);
    if (!check.ok) {
      expect(check.errors.join(' ')).toMatch(/floating/);
      expect(check.errors.join(' ')).toMatch(/image digest/);
    }
  });
});
