import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { FakeRecon, FakeScan, FakeVerify } from '@pt/services';
import type { ReportManifest } from '@pt/contracts';
import { workspaceDir, writeHint, verifyWorkspaceAudit } from '@pt/store';
import { createApp } from '../../apps/orchestrator/src/server.js';
import { tempRoot } from '../fixtures/harness.js';
import {
  makeFinding,
  makeHint,
  orchestratorConfig,
  seedApprovedScope,
  signedBody
} from '../fixtures/orchestrator.js';

function post(app: ReturnType<typeof createApp>, route: string, body: object) {
  return request(app).post(route).set('x-pt-assertion', signedBody(route, body)).send(body);
}

describe('US4 verification and report', () => {
  it('publishes only verified findings with a labeled draft', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const hash = seeded.scope.scope_hash;
    const finding = makeFinding(hash);
    const app = createApp({
      config: orchestratorConfig(root),
      adapters: {
        recon: new FakeRecon('ok', [makeHint('recon', 'strix-recon', hash)]),
        scan: new FakeScan('ok', [makeHint('scan', 'strix-scan', hash)]),
        verify: new FakeVerify('ok', [finding])
      }
    });
    await post(app, '/strix/recon', { scope_hash: hash }).expect(202);
    await post(app, '/strix/scan', { scope_hash: hash }).expect(202);
    await post(app, '/artex/verify', { scope_hash: hash }).expect(202);

    const unverified = {
      ...makeHint('scan', 'strix-scan', hash),
      title: 'Planted unverified hint'
    };
    writeHint(root, unverified);
    const drafts = path.join(workspaceDir(root, seeded.scope.slug), 'drafts');
    fs.mkdirSync(drafts, { recursive: true });
    fs.writeFileSync(path.join(drafts, 'draft.md'), 'Apply patch X');

    const response = await post(app, '/reports/build', { scope_hash: hash }).expect(201);
    const manifest = response.body as ReportManifest;
    expect(manifest.draft_included).toBe(true);
    expect(manifest.artifacts.summary_md.sha256).toHaveLength(64);

    const dir = path.join(
      workspaceDir(root, seeded.scope.slug),
      'reports',
      `report-${manifest.report_id}`
    );
    const summary = fs.readFileSync(path.join(dir, 'SUMMARY.md'), 'utf8');
    expect(summary).toContain('Verified issue');
    expect(summary).toContain('Remediation Draft (unverified)');
    expect(summary).not.toContain('Planted unverified hint');
    expect(verifyWorkspaceAudit(root, seeded.scope.slug).ok).toBe(true);
  });
});
