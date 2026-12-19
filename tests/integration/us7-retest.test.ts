import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { mintApproval } from '../../apps/gateway/src/approvals/service.js';
import type { ReportManifest, VerifiedFinding } from '@pt/contracts';
import { createApp as gatewayApp } from '../../apps/gateway/src/server.js';
import { createApp as orchestratorApp } from '../../apps/orchestrator/src/server.js';
import { FakeRecon, FakeScan, FakeVerify } from '@pt/services';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { ApprovalRepo, listAudit, listHints, VerifiedRepo, verifyReport, verifyWorkspaceAudit, workspaceDir } from '@pt/store';
import { tempRoot, testConfig, validScope } from '../fixtures/harness.js';
import {
  approvalKey,
  makeFinding,
  makeHint,
  orchestratorConfig,
  seedApprovedScope,
  signedBody
} from '../fixtures/orchestrator.js';

describe('US7 retest approvals', () => {
  it('creates a fresh 1-hour retest approval and forwards the rerun', async () => {
    const root = tempRoot();
    const received: { path?: string; body?: { scope_hash?: string } } = {};
    const stub = http.createServer((req, res) => {
      let data = '';
      req.on('data', (chunk) => (data += chunk));
      req.on('end', () => {
        received.path = req.url;
        received.body = JSON.parse(data || '{}');
        res.writeHead(201, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ report_id: 'retest-1', kind: 'retest' }));
      });
    });
    await new Promise<void>((resolve) => stub.listen(0, '127.0.0.1', resolve));
    const port = (stub.address() as AddressInfo).port;
    try {
      const config = { ...testConfig(root), orchestratorUrl: `http://127.0.0.1:${port}` };
      const app = gatewayApp({ config, revocation: { subjects: [], slugs: [] } });
      const agent = request.agent(app);
      const login = await agent.get('/auth/login?user=alice&format=json').expect(200);
      await agent.post('/scopes').send(validScope).expect(201);

      const response = await agent.post('/reports/abc/retest').expect(201);
      expect(response.body.kind).toBe('retest');
      expect(received.path).toBe('/reports/abc/retest');
      expect(received.body?.scope_hash).toMatch(/^[a-f0-9]{64}$/);
      const approvals = new ApprovalRepo(root).list<{ action: string; issued_at: string; expires_at: string }>(login.body.session.slug);
      const retest = approvals.find((item) => item.action === 'retest')!;
      expect(Date.parse(retest.expires_at) - Date.parse(retest.issued_at)).toBe(60 * 60 * 1000);
      expect(verifyWorkspaceAudit(root, login.body.session.slug).ok).toBe(true);
    } finally {
      await new Promise<void>((resolve) => stub.close(() => resolve()));
    }
  });

  it('accepts an orchestrator retest only with a fresh retest approval', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const approval = mintApproval({
      slug: seeded.scope.slug,
      scopeHash: seeded.scope.scope_hash,
      action: 'retest',
      approver: 'alice',
      key: approvalKey,
      ttlMs: 60 * 60 * 1000
    });
    const app = orchestratorApp({
      config: orchestratorConfig(root),
      adapters: { recon: new FakeRecon(), scan: new FakeScan(), verify: new FakeVerify() }
    });
    new ApprovalRepo(root).save(
      seeded.scope.slug,
      approval as unknown as Record<string, unknown>
    );
    const body = { scope_hash: seeded.scope.scope_hash };
    await request(app)
      .post('/reports/any/retest')
      .set('x-pt-assertion', signedBody('/reports/any/retest', body))
      .send(body)
      .expect(201);
    expect(approval.signature).toHaveLength(64);

    const freshRoot = tempRoot();
    const fresh = seedApprovedScope(freshRoot);
    const freshBody = { scope_hash: fresh.scope.scope_hash };
    const freshApp = orchestratorApp({
      config: orchestratorConfig(freshRoot),
      adapters: { recon: new FakeRecon(), scan: new FakeScan(), verify: new FakeVerify() }
    });
    const rejected = await request(freshApp)
      .post('/reports/any/retest')
      .set('x-pt-assertion', signedBody('/reports/any/retest', freshBody))
      .send(freshBody);
    expect(rejected.status).toBe(428);
  });

  it('marks unmatched prior findings as fixed on retest', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const hash = seeded.scope.scope_hash;
    let calls = 0;
    const finding = makeFinding(hash);
    const app = orchestratorApp({
      config: orchestratorConfig(root),
      adapters: {
        recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', hash)]),
        scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', hash)]),
        verify: {
          async verify() {
            calls += 1;
            return { ok: true, value: { outputHash: '0'.repeat(64), findings: calls === 1 ? [finding] : [] } };
          }
        }
      }
    });
    const post = (route: string, body: object) =>
      request(app).post(route).set('x-pt-assertion', signedBody(route, body)).send(body);
    await post('/strix/recon', { scope_hash: hash }).expect(202);
    await post('/strix/scan', { scope_hash: hash }).expect(202);
    await post('/artex/verify', { scope_hash: hash }).expect(202);
    const approval = mintApproval({
      slug: seeded.scope.slug,
      scopeHash: hash,
      action: 'retest',
      approver: 'alice',
      key: approvalKey,
      ttlMs: 60 * 60 * 1000
    });
    new ApprovalRepo(root).save(seeded.scope.slug, approval as unknown as Record<string, unknown>);
    await post('/reports/any/retest', { scope_hash: hash }).expect(201);
    const reportsDir = path.join(workspaceDir(root, seeded.scope.slug), 'reports');
    const retestDir = fs.readdirSync(reportsDir).find((name) => name.startsWith('retest-'))!;
    const summary = fs.readFileSync(path.join(reportsDir, retestDir, 'SUMMARY.md'), 'utf8');
    expect(summary).toContain('Retest status: fixed');
  });

  it('marks cannot-confirm when a matching hint exists but verification cannot reproduce it', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const hash = seeded.scope.scope_hash;
    let calls = 0;
    const finding = makeFinding(hash);
    const matchingHint = { ...makeHint('recon', 'strix-recon', hash), title: finding.title };
    const app = orchestratorApp({
      config: orchestratorConfig(root),
      adapters: {
        recon: new FakeRecon('ok', [matchingHint]),
        scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', hash)]),
        verify: {
          async verify() {
            calls += 1;
            return { ok: true, value: { outputHash: '0'.repeat(64), findings: calls === 1 ? [finding] : [] } };
          }
        }
      }
    });
    const post = (route: string, body: object) =>
      request(app).post(route).set('x-pt-assertion', signedBody(route, body)).send(body);
    await post('/strix/recon', { scope_hash: hash }).expect(202);
    await post('/strix/scan', { scope_hash: hash }).expect(202);
    await post('/artex/verify', { scope_hash: hash }).expect(202);
    const approval = mintApproval({
      slug: seeded.scope.slug,
      scopeHash: hash,
      action: 'retest',
      approver: 'alice',
      key: approvalKey,
      ttlMs: 60 * 60 * 1000
    });
    new ApprovalRepo(root).save(seeded.scope.slug, approval as unknown as Record<string, unknown>);
    await post('/reports/any/retest', { scope_hash: hash }).expect(201);
    const reportsDir = path.join(workspaceDir(root, seeded.scope.slug), 'reports');
    const retestDir = fs.readdirSync(reportsDir).find((name) => name.startsWith('retest-'))!;
    const summary = fs.readFileSync(path.join(reportsDir, retestDir, 'SUMMARY.md'), 'utf8');
    expect(summary).not.toContain('cannot-confirm');
    const manifest = JSON.parse(fs.readFileSync(path.join(reportsDir, retestDir, 'manifest.json'), 'utf8'));
    expect(manifest.excluded_unverified).toBe(1);
    expect(manifest.guidance.available).toBe(false);
  });

  it('caps retest verification hints and prefers scan results', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const hash = seeded.scope.scope_hash;
    const phases: string[] = [];
    const app = orchestratorApp({
      config: { ...orchestratorConfig(root), artexMaxHints: 2 },
      adapters: {
        recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', hash)]),
        scan: new FakeScan('ok', [
          makeHint('scan', 'strix-scan', hash),
          { ...makeHint('scan', 'strix-scan', hash), title: 'scan candidate 2' },
          { ...makeHint('scan', 'strix-scan', hash), title: 'scan candidate 3' }
        ]),
        verify: {
          async verify(ctx: { hints: { phase: string }[] }) {
            phases.push(...ctx.hints.map((hint) => hint.phase));
            return { ok: true, value: { outputHash: '0'.repeat(64), findings: [] } };
          }
        }
      }
    });
    const post = (route: string, body: object) =>
      request(app).post(route).set('x-pt-assertion', signedBody(route, body)).send(body);
    await post('/strix/recon', { scope_hash: hash }).expect(202);
    await post('/strix/scan', { scope_hash: hash }).expect(202);
    await post('/artex/verify', { scope_hash: hash }).expect(202);
    phases.length = 0;
    const approval = mintApproval({
      slug: seeded.scope.slug,
      scopeHash: hash,
      action: 'retest',
      approver: 'alice',
      key: approvalKey,
      ttlMs: 60 * 60 * 1000
    });
    new ApprovalRepo(root).save(seeded.scope.slug, approval as unknown as Record<string, unknown>);
    await post('/reports/any/retest', { scope_hash: hash }).expect(201);
    expect(phases).toHaveLength(2);
    expect(phases.every((phase) => phase === 'scan')).toBe(true);
    const reportsDir = path.join(workspaceDir(root, seeded.scope.slug), 'reports');
    const retestDir = fs.readdirSync(reportsDir).find((name) => name.startsWith('retest-'))!;
    const manifest = JSON.parse(fs.readFileSync(path.join(reportsDir, retestDir, 'manifest.json'), 'utf8'));
    expect(manifest.excluded_unverified).toBe(3);
    const actions = listAudit(root, seeded.scope.slug).map((entry) => entry.action);
    expect(actions).toContain('phase.start:recon');
    expect(actions).toContain('phase.start:scan');
    expect(actions).toContain('phase.start:verify');
  });

  it('marks cannot-confirm when the matching hint falls outside the verify cap', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const hash = seeded.scope.scope_hash;
    const prior = { ...makeFinding(hash), title: 'Example issue', target: 'example.test' };
    new VerifiedRepo(root).save(seeded.scope.slug, prior as unknown as Record<string, unknown>);
    const app = orchestratorApp({
      config: { ...orchestratorConfig(root), artexMaxHints: 1 },
      adapters: {
        recon: new FakeRecon('ok', [
          { ...makeHint('recon', 'strix-recon', hash), title: 'Example issue', target: 'example.test' }
        ]),
        scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', hash)]),
        verify: new FakeVerify('ok', [])
      }
    });
    const post = (route: string, body: object) =>
      request(app).post(route).set('x-pt-assertion', signedBody(route, body)).send(body);
    await post('/strix/recon', { scope_hash: hash }).expect(202);
    await post('/strix/scan', { scope_hash: hash }).expect(202);
    await post('/artex/verify', { scope_hash: hash }).expect(202);
    const approval = mintApproval({
      slug: seeded.scope.slug,
      scopeHash: hash,
      action: 'retest',
      approver: 'alice',
      key: approvalKey,
      ttlMs: 60 * 60 * 1000
    });
    new ApprovalRepo(root).save(seeded.scope.slug, approval as unknown as Record<string, unknown>);
    await post('/reports/any/retest', { scope_hash: hash }).expect(201);
    const updated = new VerifiedRepo(root)
      .list<VerifiedFinding>(seeded.scope.slug)
      .find((finding) => finding.title === 'Example issue');
    expect(updated?.retest_status).toBe('cannot-confirm');
  });

  it('keeps URL-shaped hints after normalizing them to their host', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const hash = seeded.scope.scope_hash;
    const urlHint = { ...makeHint('recon', 'strix-recon', hash), target: 'http://example.test:8080/probe' };
    const app = orchestratorApp({
      config: orchestratorConfig(root),
      adapters: {
        recon: new FakeRecon('ok', [urlHint]),
        scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', hash)]),
        verify: new FakeVerify('ok', [makeFinding(hash)])
      }
    });
    const post = (route: string, body: object) =>
      request(app).post(route).set('x-pt-assertion', signedBody(route, body)).send(body);
    await post('/strix/recon', { scope_hash: hash }).expect(202);
    await post('/strix/scan', { scope_hash: hash }).expect(202);
    await post('/artex/verify', { scope_hash: hash }).expect(202);
    const approval = mintApproval({
      slug: seeded.scope.slug,
      scopeHash: hash,
      action: 'retest',
      approver: 'alice',
      key: approvalKey,
      ttlMs: 60 * 60 * 1000
    });
    new ApprovalRepo(root).save(seeded.scope.slug, approval as unknown as Record<string, unknown>);
    await post('/reports/any/retest', { scope_hash: hash }).expect(201);
    const reconHints = listHints(root, seeded.scope.slug, 'recon');
    expect(reconHints.map((hint) => hint.target)).toContain('example.test');
    expect(reconHints.some((hint) => hint.target.includes('://'))).toBe(false);
  });

  it('reruns the phases into a retest report without touching the original', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const hash = seeded.scope.scope_hash;
    const app = orchestratorApp({
      config: orchestratorConfig(root),
      adapters: {
        recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', hash)]),
        scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', hash)]),
        verify: new FakeVerify('ok', [makeFinding(hash)])
      }
    });
    const post = (route: string, body: object) =>
      request(app).post(route).set('x-pt-assertion', signedBody(route, body)).send(body);

    await post('/strix/recon', { scope_hash: hash }).expect(202);
    await post('/strix/scan', { scope_hash: hash }).expect(202);
    await post('/artex/verify', { scope_hash: hash }).expect(202);
    const initial = (await post('/reports/build', { scope_hash: hash }).expect(201)).body as ReportManifest;

    const approval = mintApproval({
      slug: seeded.scope.slug,
      scopeHash: hash,
      action: 'retest',
      approver: 'alice',
      key: approvalKey,
      ttlMs: 60 * 60 * 1000
    });
    new ApprovalRepo(root).save(seeded.scope.slug, approval as unknown as Record<string, unknown>);

    const retest = (await post('/reports/any/retest', { scope_hash: hash }).expect(201)).body as ReportManifest;
    expect(retest.kind).toBe('retest');
    const reportsDir = path.join(workspaceDir(root, seeded.scope.slug), 'reports');
    const retestDir = fs.readdirSync(reportsDir).find((name) => name.startsWith('retest-'))!;
    expect(Boolean(retestDir)).toBe(true);
    const summary = fs.readFileSync(path.join(reportsDir, retestDir, 'SUMMARY.md'), 'utf8');
    expect(summary).toContain('Retest status: still-reproducible');
    expect(verifyReport(root, seeded.scope.slug, initial)).toBe(true);

  });
});
