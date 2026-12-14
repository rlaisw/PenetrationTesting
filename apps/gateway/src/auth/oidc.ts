import { Issuer, generators, type Client } from 'openid-client';
import type { GatewayConfig } from '../config.js';
import type { Session } from './session.js';
import { deriveSlug } from './slug.js';

export class EntraOidc {
  private client: Client | null = null;

  constructor(private readonly config: GatewayConfig) {}

  private async ensureClient(): Promise<Client> {
    if (this.client) return this.client;
    const { entraTenantId, entraClientId, entraClientSecret, entraRedirectUri } = this.config;
    if (!entraTenantId || !entraClientId || !entraClientSecret) {
      throw new Error('Entra ID is not configured');
    }
    const issuer = await Issuer.discover(
      `https://login.microsoftonline.com/${entraTenantId}/v2.0`
    );
    this.client = new issuer.Client({
      client_id: entraClientId,
      client_secret: entraClientSecret,
      redirect_uris: [entraRedirectUri],
      response_types: ['code']
    });
    return this.client;
  }

  async loginUrl(): Promise<{ url: string; state: string; nonce: string; verifier: string }> {
    const client = await this.ensureClient();
    const state = generators.state();
    const nonce = generators.nonce();
    const verifier = generators.codeVerifier();
    const url = client.authorizationUrl({
      scope: 'openid profile email',
      state,
      nonce,
      code_challenge: generators.codeChallenge(verifier),
      code_challenge_method: 'S256'
    });
    return { url, state, nonce, verifier };
  }

  async complete(
    currentUrl: string,
    state: string,
    nonce: string,
    verifier: string
  ): Promise<Session> {
    const client = await this.ensureClient();
    const tokenSet = await client.callback(
      this.config.entraRedirectUri,
      client.callbackParams(currentUrl),
      { state, nonce, code_verifier: verifier }
    );
    const claims = tokenSet.claims() as Record<string, string>;
    const subject = claims.oid ?? claims.sub;
    if (!subject) throw new Error('Entra token has no subject');
    const tenantId = claims.tid ?? this.config.entraTenantId;
    return {
      subject,
      tenantId,
      displayName: claims.name ?? claims.preferred_username ?? subject,
      slug: deriveSlug(tenantId, subject)
    };
  }
}
