import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { allowlistedTools, isToolAllowed, McpCybermes } from '@pt/services';
import { probeCybermes } from '@pt/install';

const fixture = path.resolve('tests/fixtures/fake-cybermes.mjs');

describe('Cybermes knowledge allowlist', () => {
  it('keeps knowledge tools and rejects executable ones', () => {
    const tools = [
      { name: 'search_skills' },
      { name: 'exec_shell' },
      { name: 'sop_lookup' },
      { name: 'run_scan' }
    ];
    expect(allowlistedTools(tools).map((tool) => tool.name).sort()).toEqual(['search_skills', 'sop_lookup']);
    expect(isToolAllowed('exec_shell')).toBe(false);
  });

  it('probes only allowlisted tools', async () => {
    const result = await new McpCybermes('node', [fixture]).probe(3000);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.tools).toEqual(['search_skills']);
  });

  it('fails the role when only forbidden tools exist', async () => {
    process.env.CYBERMES_FIXTURE_MODE = 'forbidden-only';
    const checks = await probeCybermes(`node ${fixture}`);
    delete process.env.CYBERMES_FIXTURE_MODE;
    expect(checks[0]).toMatchObject({ component: 'cybermes', status: 'fail' });
  });

  it('refuses a SOP call when the preferred tool is not allowlisted', async () => {
    const client = new McpCybermes('node', [fixture], 'exec_shell');
    const result = await client.sop({
      slug: 'u-0123456789abcdef',
      scopeHash: 'a'.repeat(64),
      correlationId: 'c1',
      outDir: '/tmp',
      timeoutMs: 3000,
      topic: 'example.test'
    });
    expect(result).toMatchObject({ ok: false, code: 'tool_not_allowed' });
  });

  it('returns guidance_unavailable when the MCP transport fails', async () => {
    const client = new McpCybermes(process.execPath, ['-e', 'process.exit(1)']);
    const result = await client.sop({
      slug: 'u-0123456789abcdef',
      scopeHash: 'a'.repeat(64),
      correlationId: 'c1',
      outDir: '/tmp',
      timeoutMs: 2000,
      topic: 'example.test'
    });
    expect(result).toMatchObject({ ok: false, code: 'guidance_unavailable' });
  });
});
