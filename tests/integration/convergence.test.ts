import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { artifactHashes, ensureWorkspace, listAudit, publishReportAt, verifyWorkspaceAudit } from '@pt/store';
import { createApp } from '../../apps/gateway/src/server.js';
import { signContextToken } from '../../apps/gateway/src/auth/context-token.js';
import { tempRoot, testConfig, validScope } from '../fixtures/harness.js';

async function login(app: ReturnType<typeof createApp>) {
  const agent = request.agent(app);
  const response = await agent.get('/auth/login?user=alice&format=json').expect(200);
  return { agent, session: response.body.session as { slug: string; subject: string } };
}

function publishRetestReport(root: string, slug: string) {
  ensureWorkspace(root, slug);
  const summary = '# Retest report\n\nRetest status: still-reproducible\n';
  const html = '<h1>Retest report</h1>';
  const reportId = randomUUID();
  publishReportAt(
    root,
    slug,
    `retest-20260101T000000Z-1`,
    {
      report_id: reportId,
      kind: 'retest',
      slug,
      scope_hash: 'a'.repeat(64),
      phase_run_ids: [randomUUID(), randomUUID()],
      published_at: new Date().toISOString(),
      artifacts: artifactHashes(summary, html),
      draft_included: false
    },
    summary,
    html
  );
  return reportId;
}

describe('convergence fixes', () => {
  it('serves retest reports by manifest id (T097)', async () => {
    const root = tempRoot();
    const app = createApp({ config: testConfig(root), revocation: { subjects: [], slugs: [] } });
    const { agent, session } = await login(app);
    const reportId = publishRetestReport(root, session.slug);

    const meta = await agent.get(`/reports/${reportId}`).expect(200);
    expect(meta.body.kind).toBe('retest');
    const summary = await agent.get(`/reports/${reportId}/summary`).expect(200);
    expect(summary.text).toContain('Retest status');
  });

  it('audits read actions (T100)', async () => {
    const root = tempRoot();
    const app = createApp({ config: testConfig(root), revocation: { subjects: [], slugs: [] } });
    const { agent, session } = await login(app);
    await agent.post('/scopes').send(validScope).expect(201);
    await agent.get('/scopes/current').expect(200);
    await agent.get('/reports').expect(200);
    await agent.get('/me').expect(200);
    await agent.post('/chat').send({ query: 'hello' }).expect(200);
    const token = signContextToken(testConfig(root).internalKey, {
      slug: session.slug,
      correlation_id: randomUUID(),
      exp: Math.floor(Date.now() / 1000) + 900
    });
    await request(app).get('/intake/status').set('authorization', `Bearer ${token}`).expect(200);
    const actions = new Set(listAudit(root, session.slug).map((entry) => entry.action));
    expect(actions.has('chat.message')).toBe(true);
    expect(actions.has('intake.status')).toBe(true);
    expect(actions.has('identity.read')).toBe(true);
    expect(verifyWorkspaceAudit(root, session.slug).entries).toBeGreaterThanOrEqual(6);
  });

  it('returns the full scope version lineage (T104)', async () => {
    const root = tempRoot();
    const app = createApp({ config: testConfig(root), revocation: { subjects: [], slugs: [] } });
    const { agent } = await login(app);
    const first = await agent.post('/scopes').send(validScope).expect(201);
    await agent
      .post('/scopes')
      .send({ ...validScope, targets: ['example.test', 'second.test'] })
      .expect(201);
    const versions = await agent
      .get(`/scopes/${first.body.scope.scope_id}/versions`)
      .expect(200);
    expect(versions.body.versions).toHaveLength(2);
  });

  it('rejects wildcard targets for egress enforcement (T102)', async () => {
    const root = tempRoot();
    const app = createApp({ config: testConfig(root), revocation: { subjects: [], slugs: [] } });
    const { agent } = await login(app);
    const me = await agent.get('/me').expect(200);
    const response = await agent
      .post('/scopes')
      .send({ ...validScope, targets: ['*.example.test'] })
      .expect(400);
    expect(response.body.code).toBe('invalid_payload');
    const denials = listAudit(root, me.body.slug).filter((entry) => entry.decision === 'deny');
    expect(denials.some((entry) => entry.reason === 'invalid_payload')).toBe(true);
  });

  it('exposes report status to the assistant context token (T101)', async () => {
    const root = tempRoot();
    const config = testConfig(root);
    const app = createApp({ config, revocation: { subjects: [], slugs: [] } });
    const { session } = await login(app);
    const reportId = publishRetestReport(root, session.slug);
    const token = signContextToken(config.internalKey, {
      slug: session.slug,
      correlation_id: randomUUID(),
      exp: Math.floor(Date.now() / 1000) + 900
    });
    const response = await request(app)
      .get(`/reports/${reportId}/status`)
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(response.body.kind).toBe('retest');
  });
});
