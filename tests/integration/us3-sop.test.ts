import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { McpCybermes } from '@pt/services';
import { listHints } from '@pt/store';
import { createApp } from '../../apps/orchestrator/src/server.js';
import { tempRoot } from '../fixtures/harness.js';
import { orchestratorConfig, seedApprovedScope, signedBody } from '../fixtures/orchestrator.js';

describe('US3 Cybermes SOP lane', () => {
  it('calls Cybermes over MCP and writes hints/sop', async () => {
    const root = tempRoot();
    const seeded = seedApprovedScope(root);
    const fixture = fileURLToPath(new URL('../fixtures/fake-cybermes.mjs', import.meta.url));
    const app = createApp({
      config: orchestratorConfig(root),
      adapters: { sop: new McpCybermes('node', [fixture]) }
    });
    const body = { scope_hash: seeded.scope.scope_hash };
    const response = await request(app)
      .post('/sop')
      .set('x-pt-assertion', signedBody('/sop', body))
      .send(body)
      .expect(202);
    expect(response.body.hints).toBe(1);
    const hints = listHints(root, seeded.scope.slug, 'sop');
    expect(hints).toHaveLength(1);
    expect(hints[0].source_package).toBe('cybermes');
  });
});
