import 'express-session';

/** Stored server-side in Redis; the browser only holds the session cookie. */
export interface SessionUser {
  /** Internal user id (app.users), resolved from the verified (iss, sub). */
  userId: string;
  iss: string;
  sub: string;
  email: string;
  /** Keycloak realm roles for platform staff only, never tenant authorization. */
  platformRoles: string[];
}

declare module 'express-session' {
  interface SessionData {
    user?: SessionUser;
    pkceVerifier?: string;
    oauthState?: string;
  }
}
