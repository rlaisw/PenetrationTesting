import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../apps/gateway/src/server.js';
import { verifyWorkspaceAudit } from '@pt/store';
import { tempRoot, testConfig, validScope } from '../fixtures/harness.js';

async function login(app: ReturnType<typeof createApp>, user = 'alice') {
  const agent = request.agent(app);
  const response = await agent.get(`/auth/login?user=${user}&format=json`).expect(200);
  return { agent, session: response.body.session as { slug: string; subject: string } };
}

describe('US1 scope API contract', () => {
  it('submits a scope and auto-creates approvals', async () => {
    const root = tempRoot();
    const app = createApp({
      config: testConfig(root),
      revocation: { subjects: [], slugs: [] }
    });
    const { agent, session } = await login(app);

    const response = await agent.post('/scopes').send(validScope).expect(201);
    expect(response.body.scope.version).toBe(1);
    expect(response.body.scope.scope_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(response.body.approvals).toHaveLength(3);
    expect(response.body.correlation_id).toMatch(/^[0-9a-f-]{36}$/);

    await agent.get('/scopes/current').expect(200);
    expect(verifyWorkspaceAudit(root, session.slug).ok).toBe(true);
  });

  it('returns a problem document for invalid scope input', async () => {
    const root = tempRoot();
    const app = createApp({
      config: testConfig(root),
      revocation: { subjects: [], slugs: [] }
    });
    const { agent } = await login(app);

    const response = await agent
      .post('/scopes')
      .send({ ...validScope, targets: [] })
      .expect(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.code).toBe('invalid_payload');
    expect(response.body.correlation_id).toBeTruthy();
  });

  it('rejects unauthenticated access', async () => {
    const root = tempRoot();
    const app = createApp({
      config: testConfig(root),
      revocation: { subjects: [], slugs: [] }
    });
    const response = await request(app).get('/scopes/current').expect(401);
    expect(response.body.code).toBe('unauthenticated');
  });

  it('rejects client-supplied slug parameters', async () => {
    const root = tempRoot();
    const app = createApp({
      config: testConfig(root),
      revocation: { subjects: [], slugs: [] }
    });
    const { agent } = await login(app);
    const response = await agent
      .get('/scopes/current?slug=u-aaaaaaaaaaaaaaaa')
      .expect(403);
    expect(response.body.code).toBe('forbidden');
  });
});
