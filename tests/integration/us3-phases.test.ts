import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { ReconAdapter } from '@pt/services';
import { FakeRecon, FakeScan } from '@pt/services';
import { PhaseRepo, verifyWorkspaceAudit } from '@pt/store';
import type { PhaseRun } from '@pt/contracts';
import { createApp } from '../../apps/orchestrator/src/server.js';
import { tempRoot } from '../fixtures/harness.js';
import {
  makeHint,
  orchestratorConfig,
  seedApprovedScope,
  signedBody
} from '../fixtures/orchestrator.js';

function post(app: ReturnType<typeof createApp>, path: string, body: object) {
  return request(app).post(path).set('x-pt-assertion', signedBody(path, body)).send(body);
}

describe('US3 phase ordering and concurrency', () => {
  it('runs recon then scan and writes hints to their lanes', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const hash = seeded.scope.scope_hash;
    const app = createApp({
      config: orchestratorConfig(root),
      adapters: {
        recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', hash)]),
        scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', hash)])
      }
    });
    await post(app, '/strix/recon', { scope_hash: hash }).expect(202);
    await post(app, '/strix/scan', { scope_hash: hash }).expect(202);
    const runs = new PhaseRepo(root).list<PhaseRun>(seeded.scope.slug);
    expect(runs.filter((run) => run.status === 'completed').map((run) => run.phase).sort()).toEqual([
      'recon',
      'scan'
    ]);
    expect(verifyWorkspaceAudit(root, seeded.scope.slug).ok).toBe(true);
  });

  it('denies scan before recon and audited the denial', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const app = createApp({
      config: orchestratorConfig(root),
      adapters: { recon: new FakeRecon(), scan: new FakeScan() }
    });
    const response = await post(app, '/strix/scan', { scope_hash: seeded.scope.scope_hash });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('phase_conflict');
    const audit = verifyWorkspaceAudit(root, seeded.scope.slug);
    expect(audit.ok).toBe(true);
    expect(audit.entries).toBeGreaterThan(1);
  });

  it('denies scan against a stale scope hash', async () => {
    const root = tempRoot();
    const first = seedApprovedScope(root);
    const app = createApp({
      config: orchestratorConfig(root),
      adapters: { recon: new FakeRecon(), scan: new FakeScan() }
    });
    await post(app, '/strix/recon', { scope_hash: first.scope.scope_hash }).expect(202);
    seedApprovedScope(root, { ...first.scope, targets: ['example.test', 'second.test'] });
    const response = await post(app, '/strix/scan', { scope_hash: first.scope.scope_hash });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('stale_scope');
  });

  it('allows only one run at a time', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const slow: ReconAdapter = {
      async recon() {
        await new Promise((resolve) => setTimeout(resolve, 250));
        return {
          ok: true,
          value: { assetsManifestPath: 'a.json', outputHash: '0'.repeat(64), hints: [] }
        };
      }
    };
    const app = createApp({
      config: orchestratorConfig(root),
      adapters: { recon: slow, scan: new FakeScan() }
    });
    const body = { scope_hash: seeded.scope.scope_hash };
    const [one, two] = await Promise.all([
      post(app, '/strix/recon', body),
      post(app, '/strix/recon', body)
    ]);
    expect([one.status, two.status].sort()).toEqual([202, 409]);
  });

  it('maps an adapter timeout to 504 and leaves a failed run', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const app = createApp({
      config: orchestratorConfig(root),
      adapters: { recon: new FakeRecon('timeout'), scan: new FakeScan() }
    });
    const response = await post(app, '/strix/recon', {
      scope_hash: seeded.scope.scope_hash
    });
    expect(response.status).toBe(504);
    const runs = new PhaseRepo(root).list<PhaseRun>(seeded.scope.slug);
    expect(runs.some((run) => run.status === 'failed')).toBe(true);
  });
});
