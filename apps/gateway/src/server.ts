import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { correlationMiddleware, errorHandler, notFound, securityHeaders } from '@pt/contracts';
import { loadConfig, type GatewayConfig } from './config.js';
import { loadRevocation, type Revocation } from './auth/revocation.js';
import { sessionMiddleware } from './auth/session.js';
import { auditRead } from './audit.js';
import { requireUser } from './auth/middleware.js';
import { rejectClientSlug } from './middleware/authorize.js';
import { authRouter } from './routes/auth.js';
import { scopesRouter } from './routes/scopes.js';
import { runsRouter } from './routes/runs.js';
import { reportsRouter } from './routes/reports.js';
import { retestRouter } from './routes/retest.js';
import { intakeRouter, reportStatusHandler } from './routes/intake.js';
import { chatRouter } from './routes/chat.js';

function ensureSystemAudit(dataRoot: string): void {
  const dir = path.join(dataRoot, '_system');
  fs.mkdirSync(dir, { recursive: true, mode: 0o750 });
  const file = path.join(dir, 'audit.jsonl');
  if (!fs.existsSync(file)) fs.writeFileSync(file, '', { mode: 0o640 });
}

export function createApp(deps?: { config?: GatewayConfig; revocation?: Revocation }) {
  const config = deps?.config ?? loadConfig();
  const revocation = deps?.revocation ?? loadRevocation('config/revoked-users.json');
  ensureSystemAudit(config.dataRoot);

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders());
  app.use(express.json({ limit: '1mb' }));
  app.use((req, res, next) => {
    res.setHeader('access-control-allow-origin', 'http://localhost:3000');
    res.setHeader('access-control-allow-credentials', 'true');
    res.setHeader('access-control-allow-headers', 'content-type,x-correlation-id');
    res.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use(correlationMiddleware());
  app.use(sessionMiddleware(config.sessionSecret));

  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.use('/auth', authRouter(config));
  app.use(rejectClientSlug());

  const require = requireUser({ dataRoot: config.dataRoot, revocation });
  app.get('/me', require, (req, res) => {
    const session = req.session!;
    auditRead({
      dataRoot: config.dataRoot,
      slug: session.slug,
      actor: session.subject,
      action: 'identity.read',
      correlationId: req.correlationId
    });
    res.json({
      subject: session.subject,
      display_name: session.displayName,
      slug: session.slug
    });
  });

  app.use('/scopes', scopesRouter({ config, revocation }));
  app.use('/runs', runsRouter({ config, revocation }));
  app.get('/reports/:id/status', reportStatusHandler(config));
  app.use('/reports', reportsRouter({ config, revocation }));
  app.use('/reports', retestRouter({ config, revocation }));
  app.use('/intake', intakeRouter(config));
  app.use('/chat', chatRouter({ config, revocation }));

  app.use((_req, _res, next) => next(notFound()));
  app.use(errorHandler);
  return app;
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const config = loadConfig();
  const port = Number(process.env.GATEWAY_PORT ?? 3002);
  const server = createApp({ config }).listen(port, () => {
    console.log(`gateway listening on http://localhost:${port}`);
  });
  server.requestTimeout = 0;
  server.headersTimeout = 65_000;
}
