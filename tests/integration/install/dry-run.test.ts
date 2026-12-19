import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadManifest, planInstall, renderPlan } from '@pt/install';

describe('installer dry run', () => {
  it('plans one pinned command per component without touching the host', () => {
    const manifest = loadManifest(path.resolve('install/manifest.example.json'));
    const plan = planInstall(manifest);
    expect(plan.map((item) => item.component).sort()).toEqual(['artex', 'cybermes', 'strix']);
    const rendered = renderPlan(plan, true);
    expect(rendered).toContain('[dry-run] cybermes');
    expect(rendered).toContain('pipx install strix-agent==1.8.1');
    expect(rendered).toContain('docker-compose.ghcr.yml');
  });
});
