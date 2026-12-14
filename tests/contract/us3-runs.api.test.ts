import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { FakeRecon, FakeScan } from '@pt/services';
import { createApp } from '../../apps/orchestrator/src/server.js';
import { tempRoot, validScope } from '../fixtures/harness.js';
import {
  makeHint,
  orchestratorConfig,
  seedApprovedScope,
  signedBody
} from '../fixtures/orchestrator.js';

describe('US3 run API contract', () => {
  it('rejects requests without a valid gateway assertion', async () => {
    const root = tempRoot();
    const app = createApp({
      config: orchestratorConfig(root),
      adapters: { recon: new FakeRecon(), scan: new FakeScan() }
    });
    await request(app).post('/strix/recon').send({ scope_hash: 'a'.repeat(64) }).expect(403);
  });

  it('accepts a signed recon request and completes the phase', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const hints = [makeHint('recon', 'strix-recon', seeded.scope.scope_hash)];
    const app = createApp({
      config: orchestratorConfig(root),
      adapters: { recon: new FakeRecon('ok', hints), scan: new FakeScan() }
    });
    const body = { scope_hash: seeded.scope.scope_hash };
    const response = await request(app)
      .post('/strix/recon')
      .set('x-pt-assertion', signedBody('/strix/recon', body))
      .send(body)
      .expect(202);
    expect(response.body.status).toBe('completed');
    void validScope;
  });
});
