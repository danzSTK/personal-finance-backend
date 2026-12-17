import { AUTH_CONSTANTS } from '@/common/models/constants';
import { type CookieOptions, type Response } from 'express';
import ms, { type StringValue } from 'ms';

const buildBaseCookieOptions = (path: string): CookieOptions => ({
  httpOnly: true,
  secure: AUTH_CONSTANTS.cookies.secure,
  sameSite: AUTH_CONSTANTS.cookies.sameSite,
  path,
});

const resolveMaxAgeMs = (expiresIn: StringValue | number): number => {
  if (typeof expiresIn === 'number') {
    return expiresIn;
  }

  return ms(expiresIn);
};

export const setAccessTokenCookie = (res: Response, accessToken: string, expiresIn: StringValue | number): void => {
  res.cookie(AUTH_CONSTANTS.cookies.accessTokenKey, accessToken, {
    ...buildBaseCookieOptions(AUTH_CONSTANTS.cookies.accessTokenPath),
    maxAge: resolveMaxAgeMs(expiresIn),
  });
};

export const setRefreshTokenCookie = (res: Response, refreshToken: string, expiresIn: StringValue | number): void => {
  res.cookie(AUTH_CONSTANTS.cookies.refreshTokenKey, refreshToken, {
    ...buildBaseCookieOptions(AUTH_CONSTANTS.cookies.refreshTokenPath),
    maxAge: resolveMaxAgeMs(expiresIn),
  });
};

export const clearAccessTokenCookie = (res: Response): void => {
  res.clearCookie(
    AUTH_CONSTANTS.cookies.accessTokenKey,
    buildBaseCookieOptions(AUTH_CONSTANTS.cookies.accessTokenPath),
  );
};

export const clearRefreshTokenCookie = (res: Response): void => {
  res.clearCookie(
    AUTH_CONSTANTS.cookies.refreshTokenKey,
    buildBaseCookieOptions(AUTH_CONSTANTS.cookies.refreshTokenPath),
  );
};

export const clearAuthCookies = (res: Response): void => {
  clearAccessTokenCookie(res);
  clearRefreshTokenCookie(res);
};
