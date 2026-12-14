import { pathToFileURL } from 'node:url';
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
  McpCybermes
} from '@pt/services';
import { loadConfig, type OrchestratorConfig } from './config.js';
import { requireAssertion } from './http/assertion.js';
import { strixRouter } from './routes/strix.js';
import { verifyRouter } from './routes/verify.js';
import { reportRouter } from './routes/reports.js';
import { sopRouter } from './routes/sop.js';
import { retestRouter } from './routes/retest.js';

export type Adapters = {
  recon?: ReconAdapter;
  scan?: ScanAdapter;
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
  if (!config.strixUrl) return {};
  const strix = new HttpStrix(config.strixUrl);
  return {
    recon: strix,
    scan: strix,
    verify: config.artexUrl ? new HttpArtex(config.artexUrl) : undefined,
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
  const port = Number(process.env.ORCHESTRATOR_PORT ?? 3001);
  createApp({ config }).listen(port, () => {
    console.log(`orchestrator listening on http://localhost:${port}`);
  });
}
