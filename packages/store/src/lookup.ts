import fs from 'node:fs';
import path from 'node:path';

const SLUG_RE = /^u-[a-f0-9]{16}$/;

function workspaces(dataRoot: string): string[] {
  if (!fs.existsSync(dataRoot)) return [];
  return fs
    .readdirSync(dataRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && SLUG_RE.test(entry.name))
    .map((entry) => entry.name);
}

export function findReportOwner(dataRoot: string, reportId: string): string | null {
  for (const slug of workspaces(dataRoot)) {
    const reports = path.join(dataRoot, slug, 'reports');
    if (!fs.existsSync(reports)) continue;
    for (const name of fs.readdirSync(reports)) {
      const manifestPath = path.join(reports, name, 'manifest.json');
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        if (manifest.report_id === reportId) return slug;
      } catch {
        continue;
      }
    }
  }
  return null;
}

export function findRunOwner(dataRoot: string, runId: string): string | null {
  for (const slug of workspaces(dataRoot)) {
    const file = path.join(dataRoot, slug, 'phases', `${runId}.json`);
    if (fs.existsSync(file)) return slug;
  }
  return null;
}
