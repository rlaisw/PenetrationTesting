import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../apps/gateway/src/server.js';
import { startFakeDify, type FakeDify } from '../fixtures/dify.js';
import { tempRoot, testConfig } from '../fixtures/harness.js';

let fake: FakeDify;

beforeAll(async () => {
  fake = await startFakeDify();
});

afterAll(async () => {
  await fake.close();
});

describe('fake Dify assistant', () => {
  it('proxies live chat with the app service key', async () => {
    const root = tempRoot();
    const config = {
      ...testConfig(root),
      difyMode: 'live' as const,
      difyBaseUrl: fake.baseUrl,
      difyApiKey: 'service-key'
    };
    const app = createApp({ config, revocation: { subjects: [], slugs: [] } });
    const agent = request.agent(app);
    await agent.get('/auth/login?user=alice&format=json').expect(200);

    const response = await agent.post('/chat').send({ query: 'hello' }).expect(200);
    expect(response.body.message).toBe('fake dify ok');
    expect(fake.lastAuthorization()).toBe('Bearer service-key');
  });
});
