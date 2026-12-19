import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { tempRoot } from '../../fixtures/harness.js';

function writeReady(root: string): string {
  const file = path.join(root, 'readiness.json');
  fs.writeFileSync(
    file,
    JSON.stringify({ report_id: crypto.randomUUID(), generated_at: new Date().toISOString(), verdict: 'ready', checks: [] })
  );
  return file;
}

function startLive(env: NodeJS.ProcessEnv) {
  return spawnSync('npx', ['tsx', 'apps/orchestrator/src/server.ts'], {
    encoding: 'utf8',
    timeout: 30_000,
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'development',
      AUTH_MODE: 'fake',
      LIVE_PACKAGES: '1',
      ORCHESTRATOR_PORT: '0',
      ...env
    }
  });
}

describe('live mode role gate', () => {
  it('refuses to start without the mandatory ARTEX role', () => {
    const root = tempRoot();
    const result = startLive({ READINESS_FILE: writeReady(root), STRIX_COMMAND: 'strix' });
    expect(result.status).not.toBe(0);
    expect(`${result.stderr}${result.stdout}`).toContain('mandatory role artex');
  });

  it('refuses to start when readiness is blocked', () => {
    const root = tempRoot();
    const file = path.join(root, 'blocked.json');
    fs.writeFileSync(
      file,
      JSON.stringify({ report_id: crypto.randomUUID(), generated_at: new Date().toISOString(), verdict: 'blocked', checks: [] })
    );
    const result = startLive({ READINESS_FILE: file, STRIX_COMMAND: 'strix' });
    expect(result.status).not.toBe(0);
    expect(`${result.stderr}${result.stdout}`).toContain('live mode blocked');
  });
});
