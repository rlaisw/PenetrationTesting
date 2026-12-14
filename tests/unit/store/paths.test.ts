import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ensureWorkspace, resolveArtifact } from '@pt/store';
import { tempRoot } from '../../fixtures/harness.js';

const slug = 'u-0123456789abcdef';

describe('workspace paths', () => {
  it('resolves an artifact inside the workspace', () => {
    const root = tempRoot();
    ensureWorkspace(root, slug);
    expect(resolveArtifact(root, slug, 'reports/report-1/SUMMARY.md')).toContain(slug);
  });

  it('rejects path traversal', () => {
    const root = tempRoot();
    ensureWorkspace(root, slug);
    expect(() => resolveArtifact(root, slug, '../other/secret')).toThrow();
  });

  it('rejects a symlink escaping the workspace', () => {
    const root = tempRoot();
    ensureWorkspace(root, slug);
    const outside = path.join(root, 'outside');
    fs.mkdirSync(outside);
    fs.symlinkSync(outside, path.join(root, slug, 'link'));
    expect(() => resolveArtifact(root, slug, 'link/secret')).toThrow();
  });

  it('rejects an invalid slug', () => {
    expect(() => ensureWorkspace(tempRoot(), 'not-a-slug')).toThrow();
  });
});
