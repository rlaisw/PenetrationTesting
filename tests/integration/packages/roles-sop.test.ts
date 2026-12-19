import { describe, expect, it } from 'vitest';
import request from 'supertest';
import type { SopAdapter } from '@pt/services';
import { listAudit, listHints } from '@pt/store';
import { createApp } from '../../../apps/orchestrator/src/server.js';
import { tempRoot } from '../../fixtures/harness.js';
import {
  makeHint,
  orchestratorConfig,
  seedApprovedScope,
  signedBody,
  slug
} from '../../fixtures/orchestrator.js';

function setup(sop: SopAdapter) {
  const root = tempRoot();
  const seeded = seedApprovedScope(root);
  const scopeHash = seeded.scope.scope_hash;
  const app = createApp({
    config: { ...orchestratorConfig(root), rateLimitPerMin: 100 },
    adapters: { sop }
  });
  const call = () =>
    request(app)
      .post('/sop')
      .set('x-pt-assertion', signedBody('/sop', { scope_hash: scopeHash }))
      .send({ scope_hash: scopeHash });
  return { root, app, call };
}

describe('Cybermes SOP route', () => {
  it('writes guidance hints to the SOP lane only', async () => {
    const hint = makeHint('sop', 'cybermes', 'a'.repeat(64));
    const { root, call } = setup({ sop: async () => ({ ok: true, value: { outputHash: '0'.repeat(64), hints: [hint] } }) });
    const response = await call();
    expect(response.status).toBe(202);
    expect(response.body).toEqual({ hints: 1 });
    expect(listHints(root, slug, 'sop')).toHaveLength(1);
    expect(listHints(root, slug, 'recon')).toHaveLength(0);
  });

  it('degrades to successful run without guidance and audits it', async () => {
    const { root, call } = setup({
      sop: async () => ({ ok: false, code: 'guidance_unavailable', message: 'down' })
    });
    const response = await call();
    expect(response.status).toBe(202);
    expect(response.body).toEqual({ hints: 0, guidance: 'unavailable' });
    const degraded = listAudit(root, slug).filter((entry) => entry.action === 'sop.degraded');
    expect(degraded[0]?.reason).toBe('guidance_unavailable');
  });

  it('normalizes URL-shaped guidance targets before writing', async () => {
    const hint = { ...makeHint('sop', 'cybermes', 'a'.repeat(64)), target: 'http://example.test:8080/path' };
    const { root, call } = setup({ sop: async () => ({ ok: true, value: { outputHash: '0'.repeat(64), hints: [hint] } }) });
    const response = await call();
    expect(response.status).toBe(202);
    expect(response.body).toEqual({ hints: 1 });
    expect(listHints(root, slug, 'sop')[0].target).toBe('example.test');
  });

  it('treats a forbidden tool as degraded, not fatal', async () => {
    const { call } = setup({
      sop: async () => ({ ok: false, code: 'tool_not_allowed', message: 'forbidden' })
    });
    const response = await call();
    expect(response.status).toBe(202);
    expect(response.body).toEqual({ hints: 0, guidance: 'unavailable' });
  });
});
