import fs from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { ArtexClient } from '@pt/services';
import { startFakeArtex, type FakeArtex } from '../../fixtures/fake-artex.js';

let fake: FakeArtex | null = null;
afterEach(async () => {
  if (fake) await fake.close();
  fake = null;
});

const assetsPath = '/tmp/scan-assets.json';
fs.writeFileSync(assetsPath, JSON.stringify({ targets: ['example.test'] }));

const ctx = {
  slug: 'u-0123456789abcdef',
  scopeHash: 'a'.repeat(64),
  correlationId: 'c1',
  outDir: '/tmp',
  timeoutMs: 2000,
  assetsManifestPath: assetsPath
};

describe('ARTEX scan role', () => {
  it('maps findings to scan candidates with artex provenance', async () => {
    fake = await startFakeArtex('success');
    const result = await new ArtexClient({ baseUrl: fake.baseUrl, token: 'token', pollMs: 1 }).scan(ctx);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.hints[0]).toMatchObject({
        phase: 'scan',
        lane: 'scan-artex',
        source_package: 'artex-scan'
      });
    }
  });

  it('asks for read-only discovery without exploitation', async () => {
    fake = await startFakeArtex('success');
    await new ArtexClient({ baseUrl: fake.baseUrl, token: 'token', pollMs: 1 }).scan(ctx);
    const goal = String((fake.lastBody() as { goal?: string }).goal ?? '');
    expect(goal).toMatch(/read-only/i);
    expect(goal).toMatch(/do not exploit/i);
    expect(goal).toMatch(/at most 12 candidate/i);
    expect(goal).toMatch(/do not verify/i);
    expect(goal).toMatch(/record every candidate as a finding/i);
    expect(goal).toMatch(/confirm the target answers through the task egress proxy/i);
  });

  it('reports malformed payloads as bad_response', async () => {
    fake = await startFakeArtex('malformed-findings');
    const result = await new ArtexClient({ baseUrl: fake.baseUrl, token: 'token', pollMs: 1 }).scan(ctx);
    expect(result).toMatchObject({ ok: false, code: 'bad_response' });
  });

  it('reports rejected credentials as auth_failed', async () => {
    fake = await startFakeArtex('success');
    const result = await new ArtexClient({ baseUrl: fake.baseUrl, token: 'wrong', pollMs: 1 }).scan(ctx);
    expect(result).toMatchObject({ ok: false, code: 'auth_failed' });
  });

  it('resumes a stalled scan task instead of waiting for the deadline', async () => {
    fake = await startFakeArtex('stall-once');
    const result = await new ArtexClient({
      baseUrl: fake.baseUrl,
      token: 'token',
      pollMs: 5,
      stallMs: 20
    }).scan(ctx);
    expect(result.ok).toBe(true);
    expect(fake.lastControl()).toEqual({ action: 'resume' });
  });

  it('attaches the task egress proxy to the assessment network', async () => {
    fake = await startFakeArtex('success');
    const calls: string[] = [];
    let attempts = 0;
    const result = await new ArtexClient({
      baseUrl: fake.baseUrl,
      token: 'token',
      pollMs: 1,
      proxyNetwork: 'pt-assess',
      attachTimeoutMs: 3000,
      dockerAttach: async (container, network) => {
        calls.push(`${container}:${network}`);
        attempts += 1;
        return attempts > 1;
      }
    }).scan(ctx);
    expect(result.ok).toBe(true);
    expect(calls[0]).toBe('artex-egress-1:pt-assess');
    expect(attempts).toBe(2);
  });

  it('reports an unreachable ARTEX as transport_error', async () => {
    const result = await new ArtexClient({ baseUrl: 'http://127.0.0.1:1', token: 't', pollMs: 1 }).scan(ctx);
    expect(result).toMatchObject({ ok: false, code: 'transport_error' });
  });
});
