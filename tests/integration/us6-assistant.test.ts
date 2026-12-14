import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { signContextToken } from '../../apps/gateway/src/auth/context-token.js';
import { createApp } from '../../apps/gateway/src/server.js';
import { tempRoot, testConfig, validScope } from '../fixtures/harness.js';

async function login(app: ReturnType<typeof createApp>) {
  const agent = request.agent(app);
  const response = await agent.get('/auth/login?user=alice&format=json').expect(200);
  return { agent, session: response.body.session as { slug: string } };
}

describe('US6 assistant front door', () => {
  it('proxies chat in stub mode without leaking a context token', async () => {
    const root = tempRoot();
    const app = createApp({ config: testConfig(root), revocation: { subjects: [], slugs: [] } });
    const { agent } = await login(app);
    const response = await agent
      .post('/chat')
      .send({ query: 'hello', response_mode: 'blocking' })
      .expect(200);
    expect(response.body.message).toContain('offline');
    expect(response.body.context_token).toBeUndefined();
  });

  it('accepts intake tool calls with a valid context token and rejects invalid ones', async () => {
    const root = tempRoot();
    const config = testConfig(root);
    const app = createApp({ config, revocation: { subjects: [], slugs: [] } });
    const { session } = await login(app);
    const token = signContextToken(config.internalKey, {
      slug: session.slug,
      correlation_id: randomUUID(),
      exp: Math.floor(Date.now() / 1000) + 900
    });

    await request(app)
      .post('/intake/scope')
      .set('authorization', `Bearer ${token}`)
      .send(validScope)
      .expect(201);
    const status = await request(app)
      .get('/intake/status')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(status.body.scope_version).toBe(1);
    expect(status.body.approval?.expired).toBe(false);
    expect(status.body.approval?.action).toBe('verify');

    const invalid = signContextToken('wrong-key', {
      slug: session.slug,
      correlation_id: randomUUID(),
      exp: Math.floor(Date.now() / 1000) + 900
    });
    await request(app)
      .post('/intake/scope')
      .set('authorization', `Bearer ${invalid}`)
      .send(validScope)
      .expect(401);
  });
});
