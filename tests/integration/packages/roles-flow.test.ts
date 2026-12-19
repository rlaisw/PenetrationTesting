import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { FakeRecon, FakeScan, FakeVerify } from '@pt/services';
import type { SopAdapter } from '@pt/services';
import type { VerifiedFinding } from '@pt/contracts';
import { listHints, listAudit, VerifiedRepo, workspaceDir } from '@pt/store';
import { createApp } from '../../../apps/orchestrator/src/server.js';
import { tempRoot } from '../../fixtures/harness.js';
import {
  makeFinding,
  makeHint,
  orchestratorConfig,
  seedApprovedScope,
  signedBody,
  slug
} from '../../fixtures/orchestrator.js';

function post(app: ReturnType<typeof createApp>, url: string, body: unknown) {
  return request(app).post(url).set('x-pt-assertion', signedBody(url, body)).send(body as object);
}

function setup(
  verifyFindings: VerifiedFinding[] = [makeFinding('a'.repeat(64))],
  verifyMode: 'ok' | 'upstream_failed' | 'timeout' = 'ok',
  extraScanHints = 0
) {
  const root = tempRoot();
  const seeded = seedApprovedScope(root);
  const scopeHash = seeded.scope.scope_hash;
  const scanHint = makeHint('scan', 'strix-scan', scopeHash);
  const scanHints = [
    scanHint,
    ...Array.from({ length: extraScanHints }, (_, index) => ({
      ...makeHint('scan', 'strix-scan', scopeHash),
      title: `extra candidate ${index}`
    }))
  ];
  const findings = verifyFindings.map((finding) => ({
    ...finding,
    scope_hash: scopeHash,
    hint_ids: [scanHint.hint_id] as [string, ...string[]]
  }));
  const app = createApp({
    config: { ...orchestratorConfig(root), rateLimitPerMin: 100 },
    adapters: {
      recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', scopeHash)]),
      scan: new FakeScan('ok', scanHints),
      verify: new FakeVerify(verifyMode, findings) as never
    }
  });
  return { root, scopeHash, app };
}

async function runPhases(app: ReturnType<typeof createApp>, scopeHash: string) {
  expect((await post(app, '/strix/recon', { scope_hash: scopeHash })).status).toBe(202);
  expect((await post(app, '/strix/scan', { scope_hash: scopeHash })).status).toBe(202);
  expect((await post(app, '/artex/verify', { scope_hash: scopeHash })).status).toBe(202);
}

describe('role flow', () => {
  it('publishes a verified-only report with lane separation and audit', async () => {
    const { root, scopeHash, app } = setup();
    await runPhases(app, scopeHash);
    const built = await post(app, '/reports/build', { scope_hash: scopeHash });
    expect(built.status).toBe(201);
    expect(built.body).toMatchObject({ excluded_unverified: 0, guidance: { available: false } });
    const dir = path.join(workspaceDir(root, slug), 'reports', `report-${built.body.report_id}`);
    const summary = fs.readFileSync(path.join(dir, 'SUMMARY.md'), 'utf8');
    expect(summary).toContain('Verified issue');
    expect(listHints(root, slug, 'recon')).toHaveLength(1);
    expect(listHints(root, slug, 'scan')).toHaveLength(1);
    expect(new VerifiedRepo(root).list(slug)).toHaveLength(1);
    const actions = listAudit(root, slug).map((entry) => entry.action);
    expect(actions).toContain('phase.start:verify');
    expect(actions).toContain('report.publish');
  });

  it('excludes cannot-confirm findings from the report', async () => {
    const confirmed = makeFinding('a'.repeat(64));
    const unconfirmed = { ...makeFinding('a'.repeat(64)), title: 'Unconfirmed issue', retest_status: 'cannot-confirm' as const };
    const { root, scopeHash, app } = setup([confirmed, unconfirmed]);
    await runPhases(app, scopeHash);
    const built = await post(app, '/reports/build', { scope_hash: scopeHash });
    expect(built.status).toBe(201);
    const dir = path.join(workspaceDir(root, slug), 'reports', `report-${built.body.report_id}`);
    const summary = fs.readFileSync(path.join(dir, 'SUMMARY.md'), 'utf8');
    expect(summary).toContain('Verified issue');
    expect(summary).not.toContain('Unconfirmed issue');
  });

  it('counts scan hints that ARTEX never verified', async () => {
    const { scopeHash, app } = setup([makeFinding('a'.repeat(64))], 'ok', 2);
    await runPhases(app, scopeHash);
    const built = await post(app, '/reports/build', { scope_hash: scopeHash });
    expect(built.status).toBe(201);
    expect(built.body.excluded_unverified).toBe(2);
  });

  it('marks guidance available when SOP succeeds with zero hints', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const scopeHash = seeded.scope.scope_hash;
    const sop: SopAdapter = { sop: async () => ({ ok: true, value: { outputHash: '0'.repeat(64), hints: [] } }) };
    const app = createApp({
      config: { ...orchestratorConfig(root), rateLimitPerMin: 100 },
      adapters: {
        recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', scopeHash)]),
        scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', scopeHash)]),
        verify: new FakeVerify('ok', [makeFinding(scopeHash)]),
        sop
      }
    });
    expect((await post(app, '/sop', { scope_hash: scopeHash })).status).toBe(202);
    await runPhases(app, scopeHash);
    const built = await post(app, '/reports/build', { scope_hash: scopeHash });
    expect(built.status).toBe(201);
    expect(built.body.guidance.available).toBe(true);
  });

  it('marks guidance unavailable when SOP degraded', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const scopeHash = seeded.scope.scope_hash;
    const sop: SopAdapter = {
      sop: async () => ({ ok: false, code: 'guidance_unavailable', message: 'down' })
    };
    const app = createApp({
      config: { ...orchestratorConfig(root), rateLimitPerMin: 100 },
      adapters: {
        recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', scopeHash)]),
        scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', scopeHash)]),
        verify: new FakeVerify('ok', [makeFinding(scopeHash)]),
        sop
      }
    });
    expect((await post(app, '/sop', { scope_hash: scopeHash })).status).toBe(202);
    await runPhases(app, scopeHash);
    const built = await post(app, '/reports/build', { scope_hash: scopeHash });
    expect(built.status).toBe(201);
    expect(built.body.guidance.available).toBe(false);
  });

  it('fails closed and writes no verified findings when ARTEX fails', async () => {
    const { root, scopeHash, app } = setup([], 'upstream_failed');
    expect((await post(app, '/strix/recon', { scope_hash: scopeHash })).status).toBe(202);
    expect((await post(app, '/strix/scan', { scope_hash: scopeHash })).status).toBe(202);
    const failed = await post(app, '/artex/verify', { scope_hash: scopeHash });
    expect(failed.status).toBe(502);
    expect(new VerifiedRepo(root).list(slug)).toHaveLength(0);
    const built = await post(app, '/reports/build', { scope_hash: scopeHash });
    expect(built.status).toBe(409);
    const failures = listAudit(root, slug).filter((entry) => entry.action === 'phase.fail:verify');
    expect(failures[0]?.reason).toBe('upstream_failed');
  });

  it('returns assessment_timeout when verification times out', async () => {
    const { scopeHash, app } = setup([], 'timeout');
    await post(app, '/strix/recon', { scope_hash: scopeHash });
    await post(app, '/strix/scan', { scope_hash: scopeHash });
    const failed = await post(app, '/artex/verify', { scope_hash: scopeHash });
    expect(failed.status).toBe(504);
    expect(failed.body.code).toBe('assessment_timeout');
  });
});
