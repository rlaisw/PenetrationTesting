import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { FakeRecon, FakeScan } from '@pt/services';
import { listAudit, listCandidates, listHints, workspaceDir } from '@pt/store';
import { createApp } from '../../../apps/orchestrator/src/server.js';
import { tempRoot } from '../../fixtures/harness.js';
import { makeHint, orchestratorConfig, seedApprovedScope, signedBody, slug } from '../../fixtures/orchestrator.js';

const post = (app: ReturnType<typeof createApp>, url: string, body: object) =>
  request(app).post(url).set('x-pt-assertion', signedBody(url, body)).send(body);

function setup(opts: { enabled?: boolean; strixMode?: 'ok' | 'upstream_failed'; artexMode?: 'ok' | 'upstream_failed'; artexTarget?: string } = {}) {
  const root = tempRoot();
  const seeded = seedApprovedScope(root);
  const scopeHash = seeded.scope.scope_hash;
  const artexHint = {
    ...makeHint('scan', 'strix-scan', scopeHash),
    title: 'ARTEX issue',
    target: opts.artexTarget ?? 'example.test'
  };
  const app = createApp({
    config: {
      ...orchestratorConfig(root),
      artexScanEnabled: opts.enabled ?? true,
      artexScanMaxHints: 5,
      rateLimitPerMin: 100
    },
    adapters: {
      recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', scopeHash)]),
      scan: new FakeScan(opts.strixMode ?? 'ok', [makeHint('scan', 'strix-scan', scopeHash)]),
      artexScan: new FakeScan(opts.artexMode ?? 'ok', [artexHint])
    }
  });
  return { root, app, scopeHash };
}

describe('dual scan phase', () => {
  it('runs both scanners into their own lanes', async () => {
    const { root, app, scopeHash } = setup();
    await post(app, '/strix/recon', { scope_hash: scopeHash }).expect(202);
    const scan = await post(app, '/strix/scan', { scope_hash: scopeHash }).expect(202);
    expect(scan.body.scanners).toEqual({ strix: 'ran', artex: 'ran' });
    expect(listHints(root, slug, 'scan')).toHaveLength(1);
    const lanes = listCandidates(root, slug);
    expect(lanes.map((hint) => hint.source_package).sort()).toEqual(['artex-scan', 'strix-scan']);
    const actions = listAudit(root, slug).map((entry) => entry.action);
    expect(actions).toContain('scan.start:strix');
    expect(actions).toContain('scan.start:artex');
    expect(actions).toContain('scan.merge');
  });

  it('records artex as disabled when the role is off', async () => {
    const { app, scopeHash } = setup({ enabled: false });
    await post(app, '/strix/recon', { scope_hash: scopeHash }).expect(202);
    const scan = await post(app, '/strix/scan', { scope_hash: scopeHash }).expect(202);
    expect(scan.body.scanners).toEqual({ strix: 'ran', artex: 'disabled' });
  });

  it('continues with one scanner when the other fails', async () => {
    const { app, scopeHash } = setup({ artexMode: 'upstream_failed' });
    await post(app, '/strix/recon', { scope_hash: scopeHash }).expect(202);
    const scan = await post(app, '/strix/scan', { scope_hash: scopeHash }).expect(202);
    expect(scan.body.scanners).toEqual({ strix: 'ran', artex: 'failed' });
  });

  it('caps the ARTEX scan independently so dead egress degrades fast', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const scopeHash = seeded.scope.scope_hash;
    const app = createApp({
      config: { ...orchestratorConfig(root), artexScanEnabled: true, artexScanTimeoutMs: 50, rateLimitPerMin: 100 },
      adapters: {
        recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', scopeHash)]),
        scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', scopeHash)]),
        artexScan: {
          async scan(ctx: { timeoutMs: number }) {
            await new Promise((resolve) => setTimeout(resolve, ctx.timeoutMs));
            return { ok: false, code: 'timeout', message: 'artex scan timed out' };
          }
        }
      }
    });
    await post(app, '/strix/recon', { scope_hash: scopeHash }).expect(202);
    const started = Date.now();
    const scan = await post(app, '/strix/scan', { scope_hash: scopeHash }).expect(202);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(scan.body.scanners).toEqual({ strix: 'ran', artex: 'failed' });
  });

  it('fails the phase when both scanners fail', async () => {
    const { app, scopeHash } = setup({ strixMode: 'upstream_failed', artexMode: 'upstream_failed' });
    await post(app, '/strix/recon', { scope_hash: scopeHash }).expect(202);
    await post(app, '/strix/scan', { scope_hash: scopeHash }).expect(502);
  });

  it('rejects out-of-scope candidates and keeps the run', async () => {
    const { root, app, scopeHash } = setup({ artexTarget: '10.9.9.9' });
    await post(app, '/strix/recon', { scope_hash: scopeHash }).expect(202);
    const scan = await post(app, '/strix/scan', { scope_hash: scopeHash }).expect(202);
    expect(scan.body.scanners.artex).toBe('ran');
    expect(listHints(root, slug, 'scan')).toHaveLength(1);
    const rejects = listAudit(root, slug).filter((entry) => entry.action === 'scan.reject');
    expect(rejects[0]?.reason).toBe('out_of_scope');
    expect(workspaceDir(root, slug)).toContain(slug);
  });
});
