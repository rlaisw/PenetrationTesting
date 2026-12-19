import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { ArtexClient } from '@pt/services';
import type { Hint } from '@pt/contracts';
import { startFakeArtex, type FakeArtex } from '../../fixtures/fake-artex.js';

let fake: FakeArtex | null = null;
afterEach(async () => {
  if (fake) await fake.close();
  fake = null;
});

const hint: Hint = {
  hint_id: randomUUID(),
  phase: 'scan',
  slug: 'u-0123456789abcdef',
  scope_hash: 'a'.repeat(64),
  target: 'example.test',
  source_package: 'strix-scan',
  title: 'Candidate',
  evidence_ref: 'e.json',
  detail: {},
  created_at: new Date().toISOString()
};

describe('ArtexClient contract', () => {
  it('creates a turbo-off task scoped to the slug company', async () => {
    fake = await startFakeArtex();
    const client = new ArtexClient({ baseUrl: fake.baseUrl, token: 'token', pollMs: 1 });
    const result = await client.verify({
      slug: hint.slug,
      scopeHash: hint.scope_hash,
      correlationId: 'c',
      outDir: '/tmp',
      timeoutMs: 5000,
      hints: [hint]
    });
    expect(result.ok).toBe(true);
    expect(fake.lastBody()).toMatchObject({ company_ids: [1], turbo: false });
    const body = fake.lastBody() as { goal: string };
    expect(body.goal.length).toBeGreaterThanOrEqual(80);
    expect(body.goal).toContain(hint.target);
  });
});
