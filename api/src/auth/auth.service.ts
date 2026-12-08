import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { generators, type Client, type TokenSet } from 'openid-client';
import { IdentityService } from '../identity/identity.service';
import type { SessionUser } from './session.types';

@Injectable()
export class AuthService {
  constructor(private readonly identity: IdentityService) {}

  buildAuthorizationRequest(client: Client) {
    const codeVerifier = generators.codeVerifier();
    const codeChallenge = generators.codeChallenge(codeVerifier);
    const state = generators.state();
    const url = client.authorizationUrl({
      scope: 'openid profile email',
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      state,
    });
    return { url, codeVerifier, state };
  }

  async exchangeCode(
    client: Client,
    params: { code: string; state: string; iss?: string },
    stored: { codeVerifier: string; state: string },
  ): Promise<TokenSet> {
    if (params.state !== stored.state) {
      throw new UnauthorizedException('OAuth state mismatch');
    }
    return client.callback(
      client.metadata.redirect_uris![0],
      { code: params.code, state: params.state, iss: params.iss },
      { code_verifier: stored.codeVerifier, state: stored.state },
    );
  }

  /**
   * Builds the session from the ID token returned by our own token exchange
   * (signature, issuer, audience and expiry already verified by
   * openid-client). Tenant access is NOT taken from claims: it is resolved
   * per request from memberships. A tenant_id claim, if present, is ignored.
   */
  async toSessionUser(tokenSet: TokenSet): Promise<SessionUser> {
    const claims = tokenSet.claims();
    const realmAccess =
      (claims['realm_access'] as { roles?: string[] } | undefined) ?? {};
    const email = typeof claims.email === 'string' ? claims.email : '';
    const { userId, status } = await this.identity.resolveUser({
      issuer: claims.iss,
      subject: claims.sub,
      email,
      displayName: typeof claims.name === 'string' ? claims.name : null,
    });
    if (status !== 'active') throw new ForbiddenException('User is disabled');
    return {
      userId,
      iss: claims.iss,
      sub: claims.sub,
      email,
      platformRoles: (realmAccess.roles ?? []).filter((r) =>
        r.startsWith('platform_'),
      ),
    };
  }
}
