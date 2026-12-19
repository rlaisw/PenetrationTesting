import fs from 'node:fs';
import path from 'node:path';
import { loadManifest } from './manifest.js';
import { collectReadiness } from './probes.js';
import { redact } from './secrets.js';

const manifest = process.argv[2] ?? 'install/manifest.json';
const output = process.argv[3] ?? 'install/readiness.json';

try {
  const parsed = loadManifest(manifest);
  const artex = parsed.components.find((component) => component.name === 'artex');
  const report = await collectReadiness({
    cybermesCommand: process.env.CYBERMES_MCP_COMMAND ?? '',
    strixCommand: process.env.STRIX_COMMAND ?? 'strix',
    artexUrl: process.env.ARTEX_URL ?? 'http://127.0.0.1:8787',
    artexToken: process.env.ARTEX_TOKEN ?? '',
    egressMode: (process.env.EGRESS_MODE as 'off' | 'nft') ?? 'off',
    egressBridge: process.env.EGRESS_BRIDGE ?? 'pt-assess',
    llmKey:
      process.env.LLM_API_KEY ?? process.env.OPENAI_API_KEY ?? process.env.ANTHROPIC_API_KEY ?? '',
    allowEgressOff: process.env.ALLOW_EGRESS_OFF === '1',
    artExImage: process.env.ARTEX_IMAGE ?? 'artex:local',
    artExDigest: artex?.image_digest ?? ''
  });
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(report, null, 2));
  console.log(`${report.verdict.toUpperCase()} ${output}`);
  for (const check of report.checks) {
    console.log(`${check.status.padEnd(4)} ${check.component}.${check.check} — ${redact(check.detail)}`);
  }
  process.exit(report.verdict === 'ready' ? 0 : 1);
} catch (error) {
  console.error(redact((error as Error).message));
  process.exit(2);
}
