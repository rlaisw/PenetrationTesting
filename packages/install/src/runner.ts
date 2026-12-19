import type { InstallManifest } from './manifest.js';

export type PlannedCommand = {
  component: string;
  description: string;
  command: string;
};

export function planInstall(manifest: InstallManifest): PlannedCommand[] {
  const plan: PlannedCommand[] = [];
  for (const component of manifest.components) {
    if (component.name === 'cybermes') {
      plan.push({
        component: 'cybermes',
        description: `build cybermes-mcp ${component.version} from ${component.source}`,
        command: `go build -o tools/bin/cybermes-mcp ./cmd/cybermes-mcp  # ${component.revision}`
      });
    }
    if (component.name === 'strix') {
      plan.push({
        component: 'strix',
        description: `install strix-agent ${component.version}`,
        command: `pipx install strix-agent==${component.version}`
      });
    }
    if (component.name === 'artex') {
      plan.push({
        component: 'artex',
        description: `run ARTEX ${component.version} (${component.image_digest})`,
        command: `docker compose -f docker-compose.ghcr.yml --profile build-only pull && docker compose -f docker-compose.ghcr.yml up -d`
      });
    }
  }
  return plan;
}

export function renderPlan(plan: PlannedCommand[], dryRun: boolean): string {
  return plan
    .map((item) => `${dryRun ? '[dry-run] ' : ''}${item.component}: ${item.command}`)
    .join('\n');
}
