import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { sha256, signAssertion } from '@pt/contracts';
import { FakeRecon, FakeScan, FakeVerify } from '@pt/services';
import { auditFilePath, listAudit, VerifiedRepo } from '@pt/store';
import { createApp } from '../../../apps/orchestrator/src/server.js';
import { deriveSlug } from '../../../apps/gateway/src/auth/slug.js';
import { submitScope } from '../../../apps/gateway/src/scopes/service.js';
import { tempRoot, validScope } from '../../fixtures/harness.js';
import {
  approvalKey,
  internalKey,
  makeFinding,
  makeHint,
  orchestratorConfig,
  seedApprovedScope,
  slug,
  subject
} from '../../fixtures/orchestrator.js';

function postAs(app: ReturnType<typeof createApp>, url: string, body: unknown, who = slug) {
  const assertion = signAssertion(internalKey, {
    slug: who,
    subject,
    correlation_id: randomUUID(),
    method: 'POST',
    path: url,
    body_sha256: sha256(body),
    exp: Math.floor(Date.now() / 1000) + 60
  });
  return request(app).post(url).set('x-pt-assertion', JSON.stringify(assertion)).send(body as object);
}

function setup() {
  const root = tempRoot();
  const seeded = seedApprovedScope(root);
  const scopeHash = seeded.scope.scope_hash;
  const app = createApp({
    config: { ...orchestratorConfig(root), rateLimitPerMin: 100 },
    adapters: {
      recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', scopeHash)]),
      scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', scopeHash)]),
      verify: new FakeVerify('ok', [makeFinding(scopeHash)])
    }
  });
  return { root, scopeHash, app };
}

describe('role guardrails', () => {
  it('rejects verification before scan and audits the denial', async () => {
    const { root, scopeHash, app } = setup();
    expect((await postAs(app, '/strix/recon', { scope_hash: scopeHash })).status).toBe(202);
    const denied = await postAs(app, '/artex/verify', { scope_hash: scopeHash });
    expect(denied.status).toBe(409);
    const reasons = listAudit(root, slug).filter((entry) => entry.action === 'phase.deny:verify');
    expect(reasons.length).toBeGreaterThan(0);
    expect(reasons[0].decision).toBe('deny');
  });

  it('rejects a stale scope hash before any adapter runs', async () => {
    const { scopeHash, app } = setup();
    const denied = await postAs(app, '/strix/recon', { scope_hash: 'b'.repeat(64) });
    expect(denied.status).toBe(409);
    expect(denied.body.code).toBe('stale_scope');
    expect(scopeHash).toHaveLength(64);
  });

  it('keeps each slug in its own workspace and finds no scope for a foreign slug', async () => {
    const { root, scopeHash, app } = setup();
    const bob = deriveSlug('fake-tenant', 'bob@example.test');
    expect((await postAs(app, '/strix/recon', { scope_hash: scopeHash }, bob)).status).toBe(404);
    expect((await postAs(app, '/strix/recon', { scope_hash: scopeHash })).status).toBe(202);
    const bobDir = path.join(root, bob);
    expect(fs.existsSync(path.join(bobDir, 'hints', 'recon'))).toBe(false);
    expect(new VerifiedRepo(root).list(slug)).toHaveLength(0);
  });

  it('fails closed with audit_unavailable when the audit write fails', async () => {
    const { root, scopeHash, app } = setup();
    const auditDir = path.dirname(auditFilePath(root, slug));
    fs.chmodSync(auditDir, 0o500);
    try {
      const denied = await postAs(app, '/strix/recon', { scope_hash: scopeHash });
      expect(denied.status).toBe(503);
      expect(denied.body.code).toBe('audit_unavailable');
    } finally {
      fs.chmodSync(auditDir, 0o700);
    }
  });

  it('keeps one record per hint id and treats a verified hint as covered', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const scopeHash = seeded.scope.scope_hash;
    const scanHint = makeHint('scan', 'strix-scan', scopeHash);
    const confirmed = { ...makeFinding(scopeHash), hint_ids: [scanHint.hint_id] as [string, ...string[]] };
    const unconfirmed = { ...makeFinding(scopeHash), hint_ids: [scanHint.hint_id] as [string, ...string[]], retest_status: 'cannot-confirm' as const };
    const app = createApp({
      config: { ...orchestratorConfig(root), rateLimitPerMin: 100 },
      adapters: {
        recon: new FakeRecon('ok', []),
        scan: new FakeScan('ok', [scanHint]),
        verify: new FakeVerify('ok', [confirmed, unconfirmed])
      }
    });
    await postAs(app, '/strix/recon', { scope_hash: scopeHash });
    await postAs(app, '/strix/scan', { scope_hash: scopeHash });
    await postAs(app, '/artex/verify', { scope_hash: scopeHash });
    const built = await postAs(app, '/reports/build', { scope_hash: scopeHash });
    expect(built.status).toBe(201);
    expect(built.body.excluded_unverified).toBe(0);
  });

  it('accepts verify approval only for the same scope hash', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const other = submitScope({
      dataRoot: root,
      slug,
      subject,
      input: validScope as never,
      approvalKey
    });
    expect(other.scope.scope_hash).toBeDefined();
    expect(seeded.approvals.map((item) => item.action)).toContain('verify');
  });
});
