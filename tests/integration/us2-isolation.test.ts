import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { artifactHashes, ensureWorkspace, listAudit, publishReport, verifyWorkspaceAudit } from '@pt/store';
import { createApp } from '../../apps/gateway/src/server.js';
import { tempRoot, testConfig, validScope } from '../fixtures/harness.js';

async function login(app: ReturnType<typeof createApp>, user: string) {
  const agent = request.agent(app);
  const response = await agent.get(`/auth/login?user=${user}&format=json`).expect(200);
  return { agent, slug: response.body.session.slug as string };
}

describe('US2 user isolation', () => {
  it('keeps two users in separate workspaces', async () => {
    const root = tempRoot();
    const app = createApp({ config: testConfig(root), revocation: { subjects: [], slugs: [] } });
    const alice = await login(app, 'alice');
    const bob = await login(app, 'bob');
    expect(alice.slug).not.toBe(bob.slug);

    const a = await alice.agent.post('/scopes').send(validScope).expect(201);
    const b = await bob.agent.post('/scopes').send(validScope).expect(201);
    expect(a.body.scope.slug).toBe(alice.slug);
    expect(b.body.scope.slug).toBe(bob.slug);
    expect(a.body.scope.scope_hash).not.toBe(b.body.scope.scope_hash);
  });

  it('denies reading another user report', async () => {
    const root = tempRoot();
    const app = createApp({ config: testConfig(root), revocation: { subjects: [], slugs: [] } });
    const alice = await login(app, 'alice');
    const bob = await login(app, 'bob');

    ensureWorkspace(root, alice.slug);
    const summary = '# Alice report\n';
    const html = '<h1>Alice report</h1>';
    const reportId = randomUUID();
    publishReport(
      root,
      alice.slug,
      {
        report_id: reportId,
        kind: 'initial',
        slug: alice.slug,
        scope_hash: 'a'.repeat(64),
        phase_run_ids: [randomUUID(), randomUUID()],
        published_at: new Date().toISOString(),
        artifacts: artifactHashes(summary, html),
        draft_included: false
      },
      summary,
      html
    );

    await alice.agent.get(`/reports/${reportId}`).expect(200);
    await bob.agent.get(`/reports/${reportId}`).expect(403);
    const denials = listAudit(root, bob.slug).filter((entry) => entry.decision === 'deny');
    expect(denials.some((entry) => entry.reason === 'forbidden')).toBe(true);
  });

  it('denies a revoked subject on every route and audits it', async () => {
    const root = tempRoot();
    const config = testConfig(root);
    const app = createApp({
      config,
      revocation: { subjects: ['bob@example.test'], slugs: [] }
    });
    const bob = await login(app, 'bob');
    await bob.agent.get('/me').expect(403);
    await bob.agent.get('/scopes/current').expect(403);
    const check = verifyWorkspaceAudit(root, '_system');
    expect(check.entries).toBeGreaterThan(0);

    const allowed = await login(app, 'alice');
    await allowed.agent.get('/me').expect(200);
  });
});
