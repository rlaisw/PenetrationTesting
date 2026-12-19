import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('rollback', () => {
  it('stops the stack without deleting volumes and blocks live mode', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'artex-rollback-'));
    fs.writeFileSync(path.join(root, 'docker-compose.ghcr.yml'), 'services: {}\n');
    const bin = path.join(root, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'docker'), '#!/bin/sh\necho "$@" >> "$DOCKER_LOG"\n');
    fs.chmodSync(path.join(bin, 'docker'), 0o755);
    const log = path.join(root, 'docker.log');

    execFileSync('bash', [path.resolve('scripts/install/rollback.sh')], {
      cwd: root,
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH ?? ''}`,
        ARTEX_REPO: root,
        DOCKER_LOG: log
      }
    });

    expect(fs.readFileSync(log, 'utf8')).not.toContain('down -v');
    const readiness = JSON.parse(fs.readFileSync(path.join(root, 'install/readiness.json'), 'utf8'));
    expect(readiness.verdict).toBe('blocked');
  });
});
