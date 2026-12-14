import { Router } from 'express';
import type { GatewayConfig } from '../config.js';
import { EntraOidc } from '../auth/oidc.js';
import { fakeSession } from '../auth/fake.js';
import { appendAudit } from '@pt/store';
import { newId } from '@pt/contracts';
import {
  clearSessionCookie,
  readCookie,
  setSessionCookie,
  type Session
} from '../auth/session.js';

export function authRouter(config: GatewayConfig): Router {
  const router = Router();
  const oidc = new EntraOidc(config);

  router.get('/login', async (req, res, next) => {
    try {
      if (config.authMode === 'fake') {
        const name = String(req.query.user ?? 'alice').toLowerCase();
        const session: Session = fakeSession(name);
        setSessionCookie(res, session, config.sessionSecret, false);
        appendAudit(config.dataRoot, session.slug, {
          correlation_id: req.correlationId ?? newId(),
          timestamp: new Date().toISOString(),
          slug: session.slug,
          actor: session.subject,
          action: 'auth.login',
          phase: null,
          input_hash: null,
          decision: 'allow',
          reason: ''
        });
        if (req.query.format === 'json') return res.json({ session });
        return res.redirect('/');
      }
      const { url, state, nonce, verifier } = await oidc.loginUrl();
      const temp = Buffer.from(JSON.stringify({ state, nonce, verifier })).toString('base64url');
      res.cookie('pt_oidc', temp, { httpOnly: true, sameSite: 'lax', maxAge: 10 * 60 * 1000 });
      res.redirect(url);
    } catch (error) {
      next(error);
    }
  });

  router.get('/callback', async (req, res, next) => {
    try {
      const raw = readCookie(req, 'pt_oidc');
      if (!raw) throw new Error('missing OIDC state cookie');
      const { state, nonce, verifier } = JSON.parse(
        Buffer.from(raw, 'base64url').toString('utf8')
      ) as { state: string; nonce: string; verifier: string };
      const query = new URLSearchParams(req.query as Record<string, string>).toString();
      const session = await oidc.complete(
        `${config.entraRedirectUri}?${query}`,
        state,
        nonce,
        verifier
      );
      setSessionCookie(res, session, config.sessionSecret, config.authMode === 'entra');
      appendAudit(config.dataRoot, session.slug, {
        correlation_id: req.correlationId ?? newId(),
        timestamp: new Date().toISOString(),
        slug: session.slug,
        actor: session.subject,
        action: 'auth.login',
        phase: null,
        input_hash: null,
        decision: 'allow',
        reason: ''
      });
      res.clearCookie('pt_oidc');
      res.redirect('/');
    } catch (error) {
      next(error);
    }
  });

  router.post('/logout', (req, res) => {
    if (req.session) {
      appendAudit(config.dataRoot, req.session.slug, {
        correlation_id: req.correlationId ?? newId(),
        timestamp: new Date().toISOString(),
        slug: req.session.slug,
        actor: req.session.subject,
        action: 'auth.logout',
        phase: null,
        input_hash: null,
        decision: 'allow',
        reason: ''
      });
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  return router;
}
