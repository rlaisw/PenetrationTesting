import { afterEach, describe, expect, it } from 'vitest';
import { ArtexClient } from '@pt/services';
import { makeHint } from '../../fixtures/orchestrator.js';
import { startFakeArtex, type FakeArtex } from '../../fixtures/fake-artex.js';

let fake: FakeArtex | null = null;
afterEach(async () => {
  if (fake) await fake.close();
  fake = null;
});

const scopeHash = 'a'.repeat(64);
const ctx = {
  slug: 'u-0123456789abcdef',
  scopeHash,
  correlationId: 'c1',
  outDir: '/tmp',
  timeoutMs: 2000,
  hints: [makeHint('scan', 'strix-scan', scopeHash)]
};

describe('ARTEX role errors and statuses', () => {
  it('maps reproduced findings to still-reproducible and keeps evidence references', async () => {
    fake = await startFakeArtex('success');
    const result = await new ArtexClient({ baseUrl: fake.baseUrl, token: 'token', pollMs: 1 }).verify(ctx);
    expect(result.ok).toBe(true);
    const goal = String((fake.lastBody() as { goal?: string }).goal ?? '');
    expect(goal).toContain(ctx.hints[0].title);
    expect(goal).toContain('Candidates:');
    if (result.ok) {
      expect(result.value.findings[0].retest_status).toBe('still-reproducible');
      expect(result.value.findings[0].evidence_ref).toMatch(/^artex:task\//);
    }
  });

  it('persists cannot-confirm findings instead of dropping them', async () => {
    fake = await startFakeArtex('cannot-confirm');
    const result = await new ArtexClient({ baseUrl: fake.baseUrl, token: 'token', pollMs: 1 }).verify(ctx);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.findings[0].retest_status).toBe('cannot-confirm');
  });

  it('treats pending findings from a completed verification task as confirmed', async () => {
    fake = await startFakeArtex('pending');
    const result = await new ArtexClient({ baseUrl: fake.baseUrl, token: 'token', pollMs: 1 }).verify(ctx);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.findings[0].retest_status).toBe('still-reproducible');
  });

  it('does not confirm pending findings when goals are not all met', async () => {
    fake = await startFakeArtex('pending-unmet');
    const result = await new ArtexClient({ baseUrl: fake.baseUrl, token: 'token', pollMs: 1 }).verify(ctx);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.findings[0].retest_status).toBe('cannot-confirm');
  });

  it('matches a finding to the candidate with the same weakness class', async () => {
    fake = await startFakeArtex('success');
    const other = { ...ctx.hints[0], hint_id: 'h-other', weakness_class: 'xss' };
    const target = { ...ctx.hints[0], hint_id: 'h-sqli', weakness_class: 'sqli' };
    const result = await new ArtexClient({ baseUrl: fake.baseUrl, token: 'token', pollMs: 1 }).verify({
      ...ctx,
      hints: [other, target]
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.findings[0].hint_ids).toEqual(['h-sqli']);
  });

  it('reports malformed findings payloads as bad_response', async () => {
    fake = await startFakeArtex('malformed-findings');
    const result = await new ArtexClient({ baseUrl: fake.baseUrl, token: 'token', pollMs: 1 }).verify(ctx);
    expect(result).toMatchObject({ ok: false, code: 'bad_response' });
  });

  it('reports malformed task payloads as bad_response', async () => {
    fake = await startFakeArtex('malformed-task');
    const result = await new ArtexClient({ baseUrl: fake.baseUrl, token: 'token', pollMs: 1 }).verify(ctx);
    expect(result).toMatchObject({ ok: false, code: 'bad_response' });
  });

  it('reports an unreachable ARTEX as transport_error', async () => {
    const result = await new ArtexClient({ baseUrl: 'http://127.0.0.1:1', token: 'token', pollMs: 1 }).verify(ctx);
    expect(result).toMatchObject({ ok: false, code: 'transport_error' });
  });

  it('reports rejected credentials as auth_failed without echoing the token', async () => {
    fake = await startFakeArtex('success');
    const secret = 'super-secret-token-value';
    const result = await new ArtexClient({ baseUrl: fake.baseUrl, token: secret, pollMs: 1 }).verify(ctx);
    expect(result).toMatchObject({ ok: false, code: 'auth_failed' });
    expect(JSON.stringify(result)).not.toContain(secret);
  });
});
