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

const ctx = {
  slug: hint.slug,
  scopeHash: hint.scope_hash,
  correlationId: 'c1',
  outDir: '/tmp',
  timeoutMs: 5000,
  hints: [hint]
};

describe('ArtexClient', () => {
  it('creates a turbo-off task with a numeric company and exports verified findings', async () => {
    fake = await startFakeArtex();
    const client = new ArtexClient({ baseUrl: fake.baseUrl, token: 'token', pollMs: 1 });
    const result = await client.verify(ctx);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.findings[0].hint_ids).toEqual([hint.hint_id]);
      expect(result.value.findings[0].verifier).toBe('artex');
    }
    expect(fake.lastBody()).toMatchObject({ company_ids: [1], turbo: false });
  });

  it('logs in with credentials and exports nothing from a failed task', async () => {
    fake = await startFakeArtex('failed');
    const client = new ArtexClient({
      baseUrl: fake.baseUrl,
      username: 'ARTEX',
      password: 'pw',
      pollMs: 1
    });
    const result = await client.verify(ctx);
    expect(result.ok).toBe(false);
  });

  it('fails closed on auth errors', async () => {
    fake = await startFakeArtex();
    const client = new ArtexClient({ baseUrl: fake.baseUrl, token: 'wrong', pollMs: 1 });
    const result = await client.verify(ctx);
    expect(result.ok).toBe(false);
  });
});
