import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { approvalGate } from '@pt/guardrails';
import { createApp } from '../../apps/gateway/src/server.js';
import { tempRoot, testConfig, validScope } from '../fixtures/harness.js';

describe('US1 scope and approval lifecycle', () => {
  it('creates a new version on edit and invalidates the prior approval', async () => {
    const root = tempRoot();
    const config = testConfig(root);
    const app = createApp({ config, revocation: { subjects: [], slugs: [] } });
    const agent = request.agent(app);
    await agent.get('/auth/login?user=alice&format=json').expect(200);

    const first = await agent.post('/scopes').send(validScope).expect(201);
    const firstApproval = first.body.approvals.find(
      (approval: { action: string }) => approval.action === 'recon'
    );

    const edited = await agent
      .post('/scopes')
      .send({ ...validScope, targets: ['example.test', 'second.test'] })
      .expect(201);
    expect(edited.body.scope.version).toBe(2);
    expect(edited.body.scope.scope_hash).not.toBe(first.body.scope.scope_hash);

    const decision = approvalGate(firstApproval, {
      scopeHash: edited.body.scope.scope_hash,
      action: 'recon',
      signingKey: config.approvalKey
    });
    expect(decision).toEqual({ allow: false, reason: 'stale_scope' });
  });
});
