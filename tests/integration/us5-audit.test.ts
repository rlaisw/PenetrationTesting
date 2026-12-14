import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { FakeRecon, FakeScan } from '@pt/services';
import { PhaseRepo, verifyWorkspaceAudit, workspaceDir } from '@pt/store';
import type { PhaseRun } from '@pt/contracts';
import { createApp } from '../../apps/orchestrator/src/server.js';
import { tempRoot } from '../fixtures/harness.js';
import {
  orchestratorConfig,
  seedApprovedScope,
  signedBody
} from '../fixtures/orchestrator.js';

describe('US5 fail-closed audit', () => {
  it('refuses to run when the audit sink is unwritable', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const auditFile = path.join(workspaceDir(root, seeded.scope.slug), 'audit', 'audit.jsonl');
    fs.chmodSync(auditFile, 0o440);
    const app = createApp({
      config: orchestratorConfig(root),
      adapters: { recon: new FakeRecon(), scan: new FakeScan() }
    });
    const body = { scope_hash: seeded.scope.scope_hash };
    const response = await request(app)
      .post('/strix/recon')
      .set('x-pt-assertion', signedBody('/strix/recon', body))
      .send(body);
    fs.chmodSync(auditFile, 0o640);

    expect(response.status).toBe(503);
    expect(response.body.code).toBe('audit_unavailable');
    const runs = new PhaseRepo(root).list<PhaseRun>(seeded.scope.slug);
    expect(runs).toHaveLength(0);
  });

  it('detects a tampered audit chain', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const file = path.join(workspaceDir(root, seeded.scope.slug), 'audit', 'audit.jsonl');
    const tampered = fs.readFileSync(file, 'utf8').replace('scope.submit', 'scope.tampered');
    fs.writeFileSync(file, tampered);
    expect(verifyWorkspaceAudit(root, seeded.scope.slug).ok).toBe(false);
  });
});
