import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import express from 'express';
import { correlationMiddleware, errorHandler, notFound, securityHeaders } from '@pt/contracts';
import {
  FakeRecon,
  FakeScan,
  FakeVerify,
  HttpArtex,
  HttpStrix,
  type ReconAdapter,
  type ScanAdapter,
  type VerifyAdapter,
  type SopAdapter,
  McpCybermes,
  CliStrix,
  ArtexClient
} from '@pt/services';
import { loadConfig, roleStatus, type OrchestratorConfig } from './config.js';
import { loadManifest, packagePreflight, requireReady, resolveSecretRefs } from '@pt/install';
import { requireAssertion } from './http/assertion.js';
import { strixRouter } from './routes/strix.js';
import { verifyRouter } from './routes/verify.js';
import { reportRouter } from './routes/reports.js';
import { sopRouter } from './routes/sop.js';
import { retestRouter } from './routes/retest.js';

export type Adapters = {
  recon?: ReconAdapter;
  scan?: ScanAdapter;
  artexScan?: ScanAdapter;
  verify?: VerifyAdapter;
  sop?: SopAdapter;
};

export function defaultAdapters(config: OrchestratorConfig): Adapters {
  if (config.fakeAdapters) {
    return {
      recon: new FakeRecon(),
      scan: new FakeScan(),
      verify: new FakeVerify(),
      sop: {
        async sop() {
          return { ok: true, value: { outputHash: '0'.repeat(64), hints: [] } };
        }
      }
    };
  }
  const cli = config.strixCommand
    ? new CliStrix({
        command: config.strixCommand,
        cwd: process.env.STRIX_CWD ?? process.cwd(),
        llm: config.strixLlm,
        apiKey: config.strixApiKey,
        instruction: config.strixInstruction,
        scanMode: config.strixScanMode,
        maxTurns: config.strixMaxTurns,
        timeoutMs: config.runTimeoutMs
      })
    : null;
  const http = !cli && config.strixUrl ? new HttpStrix(config.strixUrl) : null;
  const strix = cli ?? http;
  return {
    recon: strix ?? undefined,
    scan: strix ?? undefined,
    artexScan:
      config.artexScanEnabled && config.artexUrl && config.artexToken
        ? new ArtexClient({
            baseUrl: config.artexUrl,
            token: config.artexToken,
            timeoutMs: config.runTimeoutMs,
            proxyNetwork: config.egressBridge
          })
        : undefined,
    verify:
      config.artexUrl && config.artexToken
        ? new ArtexClient({
            baseUrl: config.artexUrl,
            token: config.artexToken,
            timeoutMs: config.runTimeoutMs,
            proxyNetwork: config.egressBridge
          })
        : config.artexUrl
          ? new HttpArtex(config.artexUrl)
          : undefined,
    sop: config.cybermesCommand
      ? new McpCybermes(config.cybermesCommand.split(/\s+/)[0], config.cybermesCommand.split(/\s+/).slice(1))
      : undefined
  };
}

export function createApp(deps?: { config?: OrchestratorConfig; adapters?: Adapters }) {
  const config = deps?.config ?? loadConfig();
  const adapters = deps?.adapters ?? defaultAdapters(config);
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders());
  app.use(express.json({ limit: '1mb' }));
  app.use(correlationMiddleware());
  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.use(requireAssertion(config.internalKey));
  app.use('/strix', strixRouter({ config, adapters }));
  app.use('/artex/verify', verifyRouter({ config, adapter: adapters.verify }));
  app.use('/sop', sopRouter({ config, adapter: adapters.sop }));
  app.use('/reports', reportRouter(config));
  app.use('/reports', retestRouter({ config, adapters }));
  app.use((_req, _res, next) => next(notFound()));
  app.use(errorHandler);
  return app;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const config = loadConfig();
  if (process.env.LIVE_PACKAGES === '1') {
    const readinessPath = process.env.READINESS_FILE ?? 'install/readiness.json';
    const manifestPath = process.env.MANIFEST_FILE ?? 'install/manifest.json';
    if (!fs.existsSync(readinessPath)) throw new Error(`live mode blocked: not_ready (${readinessPath} missing)`);
    requireReady(JSON.parse(fs.readFileSync(readinessPath, 'utf8')));
    for (const role of roleStatus(config).filter((entry) => entry.mandatory && !entry.enabled)) {
      throw new Error(`live mode blocked: not_ready (mandatory role ${role.name} not configured)`);
    }
    if (!config.strixCommand && !config.strixUrl) {
      throw new Error('live mode blocked: not_ready (strix recon/scan role not configured)');
    }
    const manifest = loadManifest(manifestPath);
    resolveSecretRefs(manifest);
    const errors = packagePreflight({
      nodeEnv: process.env.NODE_ENV ?? 'development',
      authMode: process.env.AUTH_MODE ?? 'fake',
      livePackages: true,
      secretNames: manifest.components.flatMap((component) => component.secret_refs),
      env: process.env
    });
    if (errors.length) throw new Error(`live mode preflight failed: ${errors.join('; ')}`);
  }
  const port = Number(process.env.ORCHESTRATOR_PORT ?? 3001);
  const server = createApp({ config }).listen(port, () => {
    console.log(`orchestrator listening on http://localhost:${port}`);
  });
  server.requestTimeout = 0;
  server.headersTimeout = 65_000;
}
