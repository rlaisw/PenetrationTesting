import { Router } from 'express';
import { AppError, newId } from '@pt/contracts';
import type { GatewayConfig } from '../config.js';
import { requireUser } from '../auth/middleware.js';
import type { Revocation } from '../auth/revocation.js';
import { signContextToken } from '../auth/context-token.js';
import { auditRead } from '../audit.js';

export function chatRouter(opts: { config: GatewayConfig; revocation: Revocation }): Router {
  const router = Router();
  const require = requireUser({ dataRoot: opts.config.dataRoot, revocation: opts.revocation });

  router.post('/', require, async (req, res, next) => {
    const session = req.session!;
    const correlationId = req.correlationId ?? newId();
    const context = signContextToken(opts.config.internalKey, {
      slug: session.slug,
      correlation_id: correlationId,
      exp: Math.floor(Date.now() / 1000) + 15 * 60
    });
    auditRead({
      dataRoot: opts.config.dataRoot,
      slug: session.slug,
      actor: session.subject,
      action: 'chat.message',
      correlationId
    });
    if (opts.config.difyMode === 'stub') {
      return res.json({ message: 'Assistant is offline in stub mode.' });
    }
    try {
      const response = await fetch(`${opts.config.difyBaseUrl}/v1/chat-messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${opts.config.difyApiKey}`
        },
        body: JSON.stringify({
          ...req.body,
          user: session.slug,
          inputs: {
            ...(req.body?.inputs ?? {}),
            context_token: context,
            app_id: opts.config.difyAppId
          }
        })
      });
      const body = await response.text();
      res.status(response.status).type('application/json').send(body);
    } catch {
      next(new AppError(502, 'assessment_failed', 'Assistant is unreachable'));
    }
  });

  return router;
}
