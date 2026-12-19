import { describe, expect, it } from 'vitest';
import request from 'supertest';
import type { VerifiedFinding } from '@pt/contracts';
import { FakeRecon, FakeScan } from '@pt/services';
import { listAudit, VerifiedRepo, workspaceDir } from '@pt/store';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../../apps/orchestrator/src/server.js';
import { tempRoot } from '../../fixtures/harness.js';
import { makeFinding, makeHint, orchestratorConfig, seedApprovedScope, signedBody, slug } from '../../fixtures/orchestrator.js';

describe('merged verification', () => {
  it('labels provenance and reports per-source coverage', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const scopeHash = seeded.scope.scope_hash;
    const strixHint = { ...makeHint('scan', 'strix-scan', scopeHash), title: 'Strix issue' };
    const artexHint = { ...makeHint('scan', 'strix-scan', scopeHash), title: 'ARTEX issue' };
    const app = createApp({
      config: { ...orchestratorConfig(root), artexScanEnabled: true, artexScanMaxHints: 5, artexMaxHints: 5, rateLimitPerMin: 100 },
      adapters: {
        recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', scopeHash)]),
        scan: new FakeScan('ok', [strixHint]),
        artexScan: new FakeScan('ok', [artexHint]),
        verify: {
          async verify(ctx: { hints: { hint_id: string; title: string; target: string }[] }) {
            const findings: VerifiedFinding[] = ctx.hints
              .filter((hint) => hint.title.endsWith('issue'))
              .map((hint) => ({
                ...makeFinding(scopeHash),
                finding_id: randomUUID(),
                hint_ids: [hint.hint_id],
                title: hint.title,
                target: hint.target
              }));
            return { ok: true, value: { outputHash: 'a'.repeat(64), findings } };
          }
        }
      }
    });
    const post = (url: string, body: object) =>
      request(app).post(url).set('x-pt-assertion', signedBody(url, body)).send(body);
    await post('/strix/recon', { scope_hash: scopeHash }).expect(202);
    await post('/strix/scan', { scope_hash: scopeHash }).expect(202);
    const verified = await post('/artex/verify', { scope_hash: scopeHash }).expect(202);
    expect(verified.body.status).toBe('completed');
    const findings = new VerifiedRepo(root).list<VerifiedFinding>(slug);
    const byTitle = Object.fromEntries(findings.map((finding) => [finding.title, finding]));
    expect(byTitle['Strix issue'].verification_mode).toBe('independent');
    expect(byTitle['ARTEX issue'].verification_mode).toBe('self-verified');
    const built = await post('/reports/build', { scope_hash: scopeHash }).expect(201);
    expect(built.body.scanners).toEqual({
      strix: { status: 'ran', candidates: 1, confirmed: 1 },
      artex: { status: 'ran', candidates: 1, confirmed: 1 }
    });
    expect(listAudit(root, slug).some((entry) => entry.action === 'report.publish')).toBe(true);
    expect(workspaceDir(root, slug)).toContain(slug);
  });
});
