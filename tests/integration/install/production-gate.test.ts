import { describe, expect, it } from 'vitest';
import { packagePreflight } from '@pt/install';

describe('production preflight', () => {
  it('reports missing live package inputs', () => {
    const errors = packagePreflight({
      nodeEnv: 'production',
      authMode: 'fake',
      livePackages: true,
      secretNames: ['ARTEX_TOKEN'],
      env: {}
    });
    expect(errors).toContain('fake auth is not allowed in production live mode');
    expect(errors).toContain('missing secret ARTEX_TOKEN');
    expect(errors).toContain('missing CYBERMES_MCP_COMMAND');
  });

  it('passes when live inputs are complete', () => {
    const errors = packagePreflight({
      nodeEnv: 'production',
      authMode: 'entra',
      livePackages: true,
      secretNames: ['ARTEX_TOKEN'],
      env: {
        ARTEX_TOKEN: 't',
        CYBERMES_MCP_COMMAND: '/bin/cybermes-mcp',
        STRIX_COMMAND: 'strix',
        ARTEX_URL: 'http://127.0.0.1:8787'
      }
    });
    expect(errors).toEqual([]);
  });
});
