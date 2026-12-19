import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeArtex } from '@pt/install';

afterEach(() => vi.unstubAllGlobals());

const response = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

function stubArtex(settings: Record<string, unknown>, settingsStatus = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      if (input.endsWith('/api/health')) return response(200, { ok: true });
      if (input.endsWith('/api/tasks')) return response(200, []);
      if (input.includes('/api/exploration/findings')) return response(200, []);
      if (input.endsWith('/api/settings')) return response(settingsStatus, settings);
      return response(404, {});
    })
  );
}

describe('ARTEX capture readiness probe', () => {
  it('passes when traffic capture and agent traffic binding are enabled', async () => {
    stubArtex({ traffic_capture: true, agent_traffic_binding: true });
    const checks = await probeArtex('http://127.0.0.1:8787', 't', 'k', '', '');
    expect(checks.find((c) => c.check === 'capture')).toMatchObject({ status: 'pass' });
  });

  it('fails when either setting is disabled', async () => {
    stubArtex({ traffic_capture: true, agent_traffic_binding: false });
    const checks = await probeArtex('http://127.0.0.1:8787', 't', 'k', '', '');
    expect(checks.find((c) => c.check === 'capture')).toMatchObject({ status: 'fail' });
  });

  it('fails when the settings endpoint is unreachable', async () => {
    stubArtex({}, 500);
    const checks = await probeArtex('http://127.0.0.1:8787', 't', 'k', '', '');
    expect(checks.find((c) => c.check === 'capture')).toMatchObject({ status: 'fail' });
  });
});
