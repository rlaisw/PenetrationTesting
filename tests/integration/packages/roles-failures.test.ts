import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { FakeRecon, FakeScan, FakeVerify } from '@pt/services';
import { defaultAdapters } from '../../../apps/orchestrator/src/server.js';
import { createApp } from '../../../apps/orchestrator/src/server.js';
import { loadConfig, roleStatus } from '../../../apps/orchestrator/src/config.js';
import { listAudit, VerifiedRepo } from '@pt/store';
import { tempRoot } from '../../fixtures/harness.js';
import {
  makeHint,
  orchestratorConfig,
  seedApprovedScope,
  signedBody,
  slug
} from '../../fixtures/orchestrator.js';

function post(app: ReturnType<typeof createApp>, url: string, body: unknown) {
  return request(app).post(url).set('x-pt-assertion', signedBody(url, body)).send(body as object);
}

describe('role failure paths', () => {
  it('returns 503 not_ready and audits when the verify role is not configured', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const scopeHash = seeded.scope.scope_hash;
    const app = createApp({
      config: { ...orchestratorConfig(root), rateLimitPerMin: 100 },
      adapters: {
        recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', scopeHash)]),
        scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', scopeHash)])
      }
    });
    await post(app, '/strix/recon', { scope_hash: scopeHash });
    await post(app, '/strix/scan', { scope_hash: scopeHash });
    const denied = await post(app, '/artex/verify', { scope_hash: scopeHash });
    expect(denied.status).toBe(503);
    expect(denied.body.code).toBe('assessment_failed');
    const audit = listAudit(root, slug).filter((entry) => entry.action === 'phase.deny:verify');
    expect(audit[0]?.reason).toBe('not_ready');
  });

  it('FAKE_ADAPTERS=1 selects fakes even with live package env present', () => {
    const config = loadConfig({
      FAKE_ADAPTERS: '1',
      STRIX_COMMAND: 'strix',
      ARTEX_URL: 'http://127.0.0.1:8787',
      ARTEX_TOKEN: 't',
      CYBERMES_MCP_COMMAND: '/bin/cybermes-mcp'
    });
    const adapters = defaultAdapters(config);
    expect(adapters.recon).toBeInstanceOf(FakeRecon);
    expect(adapters.scan).toBeInstanceOf(FakeScan);
    expect(adapters.verify).toBeInstanceOf(FakeVerify);
  });

  it('caps hints sent to ARTEX and prioritizes scan results', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const scopeHash = seeded.scope.scope_hash;
    let received: string[] = [];
    const app = createApp({
      config: { ...orchestratorConfig(root), rateLimitPerMin: 100, artexMaxHints: 2 },
      adapters: {
        recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', scopeHash)]),
        scan: new FakeScan('ok', [
          makeHint('scan', 'strix-scan', scopeHash),
          { ...makeHint('scan', 'strix-scan', scopeHash), title: 'second candidate' }
        ]),
        verify: {
          async verify(ctx: { hints: { phase: string }[] }) {
            received = ctx.hints.map((hint) => hint.phase);
            return { ok: true, value: { outputHash: '0'.repeat(64), findings: [] } };
          }
        }
      }
    });
    await post(app, '/strix/recon', { scope_hash: scopeHash });
    await post(app, '/strix/scan', { scope_hash: scopeHash });
    await post(app, '/artex/verify', { scope_hash: scopeHash });
    expect(received).toEqual(['scan', 'scan']);
  });

  it('caps verification independently and fails closed without verified writes', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const scopeHash = seeded.scope.scope_hash;
    const app = createApp({
      config: { ...orchestratorConfig(root), rateLimitPerMin: 100, artexVerifyTimeoutMs: 50 },
      adapters: {
        recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', scopeHash)]),
        scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', scopeHash)]),
        verify: {
          async verify(ctx: { timeoutMs: number }) {
            await new Promise((resolve) => setTimeout(resolve, ctx.timeoutMs));
            return { ok: false, code: 'timeout', message: 'verification timed out' };
          }
        }
      }
    });
    await post(app, '/strix/recon', { scope_hash: scopeHash });
    await post(app, '/strix/scan', { scope_hash: scopeHash });
    const started = Date.now();
    const failed = await post(app, '/artex/verify', { scope_hash: scopeHash });
    expect(failed.status).toBe(504);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(new VerifiedRepo(root).list(slug)).toHaveLength(0);
  });

  it('restores the same role state from the same configuration', () => {
    const env = {
      STRIX_COMMAND: 'strix',
      ARTEX_URL: 'http://127.0.0.1:8787',
      ARTEX_TOKEN: 't',
      CYBERMES_MCP_COMMAND: '/bin/cybermes-mcp'
    };
    expect(roleStatus(loadConfig(env))).toEqual(roleStatus(loadConfig(env)));
  });
});
