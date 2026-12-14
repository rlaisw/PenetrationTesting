import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../apps/gateway/src/server.js';
import { listAudit, verifyWorkspaceAudit } from '@pt/store';
import { tempRoot, testConfig } from '../fixtures/harness.js';

describe('US2 auth API contract', () => {
  it('logs in, exposes identity, and logs out', async () => {
    const root = tempRoot();
    const app = createApp({ config: testConfig(root), revocation: { subjects: [], slugs: [] } });
    const agent = request.agent(app);

    await request(app).get('/me').expect(401);
    const login = await agent.get('/auth/login?user=alice&format=json').expect(200);
    expect(login.body.session.subject).toBe('alice@example.test');

    const me = await agent.get('/me').expect(200);
    expect(me.body.display_name).toBe('Alice');
    expect(me.body.slug).toMatch(/^u-[a-f0-9]{16}$/);
    expect(listAudit(root, me.body.slug).some((entry) => entry.action === 'auth.login')).toBe(true);

    await agent.post('/auth/logout').expect(200);
    expect(listAudit(root, me.body.slug).some((entry) => entry.action === 'auth.logout')).toBe(true);
    await agent.get('/me').expect(401);
  });

  it('records unauthenticated denials in the system audit log', async () => {
    const root = tempRoot();
    const app = createApp({ config: testConfig(root), revocation: { subjects: [], slugs: [] } });
    await request(app).get('/me').expect(401);
    const check = verifyWorkspaceAudit(root, '_system');
    expect(check.ok).toBe(true);
    expect(check.entries).toBeGreaterThan(0);
  });
});
