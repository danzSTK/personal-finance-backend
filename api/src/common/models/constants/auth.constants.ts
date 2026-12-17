import { AppStatus } from '../enums';

const csrfAllowedOrigins = (process.env.CSRF_ALLOWED_ORIGINS ?? process.env.FRONTEND_URL ?? '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

export const AUTH_CONSTANTS = {
  cookies: {
    refreshTokenKey: 'refreshToken',
    accessTokenKey: 'accessToken',
    refreshTokenPath: '/auth',
    accessTokenPath: '/',
    secure: process.env.NODE_ENV === AppStatus.PRODUCTION,
    sameSite: 'lax',
    /**
     * Cookie de correlação do `state` OAuth do Google com o navegador que iniciou o fluxo.
     * `Path` restrito ao callback de cada fluxo; `HttpOnly` + `SameSite=Lax` (o callback é
     * uma navegação GET top-level vinda do Google) + `Secure` conforme os demais cookies.
     */
    googleOAuthState: {
      ttlMs: 10 * 60 * 1000,
      login: { key: 'googleOAuthState', path: '/auth/google/callback' },
      link: { key: 'googleLinkOAuthState', path: '/auth/providers/link/google/callback' },
    },
  },
  csrf: {
    allowedOrigins: csrfAllowedOrigins,
  },

  throttles: {
    signin: {
      ttl: 60000,
      limit: 5,
      blockDuration: 600000,
    },
    signup: {
      ttl: 600000,
      limit: 10,
      blockDuration: 1800000,
    },
  },
  sessions: {
    maxActivePerUser: 10,
  },
} as const;
