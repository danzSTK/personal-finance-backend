import { AUTH_CONSTANTS } from '@/common/models/constants';
import {
  clearAccessTokenCookie,
  clearAuthCookies,
  clearRefreshTokenCookie,
  setAccessTokenCookie,
  setRefreshTokenCookie,
} from '@/common/utils/auth-cookies.util';
import { type Response } from 'express';

describe('auth-cookies.util', () => {
  let res: jest.Mocked<Pick<Response, 'cookie' | 'clearCookie'>>;

  beforeEach(() => {
    res = {
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    };
  });

  it('sets accessToken cookie with AUTH_CONSTANTS attributes and resolved maxAge', () => {
    setAccessTokenCookie(res as unknown as Response, 'access-jwt', '15m');

    expect(res.cookie).toHaveBeenCalledWith(AUTH_CONSTANTS.cookies.accessTokenKey, 'access-jwt', {
      httpOnly: true,
      secure: AUTH_CONSTANTS.cookies.secure,
      sameSite: AUTH_CONSTANTS.cookies.sameSite,
      path: AUTH_CONSTANTS.cookies.accessTokenPath,
      maxAge: 15 * 60 * 1000,
    });
  });

  it('sets refreshToken cookie with AUTH_CONSTANTS attributes and numeric maxAge', () => {
    setRefreshTokenCookie(res as unknown as Response, 'refresh-jwt', 604_800_000);

    expect(res.cookie).toHaveBeenCalledWith(AUTH_CONSTANTS.cookies.refreshTokenKey, 'refresh-jwt', {
      httpOnly: true,
      secure: AUTH_CONSTANTS.cookies.secure,
      sameSite: AUTH_CONSTANTS.cookies.sameSite,
      path: AUTH_CONSTANTS.cookies.refreshTokenPath,
      maxAge: 604_800_000,
    });
  });

  it('clears accessToken cookie with the exact same security attributes and path used when setting it', () => {
    clearAccessTokenCookie(res as unknown as Response);

    expect(res.clearCookie).toHaveBeenCalledWith(AUTH_CONSTANTS.cookies.accessTokenKey, {
      httpOnly: true,
      secure: AUTH_CONSTANTS.cookies.secure,
      sameSite: AUTH_CONSTANTS.cookies.sameSite,
      path: AUTH_CONSTANTS.cookies.accessTokenPath,
    });
  });

  it('clears refreshToken cookie with the exact same security attributes and path used when setting it', () => {
    clearRefreshTokenCookie(res as unknown as Response);

    expect(res.clearCookie).toHaveBeenCalledWith(AUTH_CONSTANTS.cookies.refreshTokenKey, {
      httpOnly: true,
      secure: AUTH_CONSTANTS.cookies.secure,
      sameSite: AUTH_CONSTANTS.cookies.sameSite,
      path: AUTH_CONSTANTS.cookies.refreshTokenPath,
    });
  });

  it('clearAuthCookies clears both accessToken and refreshToken with coherent attributes', () => {
    clearAuthCookies(res as unknown as Response);

    expect(res.clearCookie).toHaveBeenCalledTimes(2);
    expect(res.clearCookie).toHaveBeenNthCalledWith(1, AUTH_CONSTANTS.cookies.accessTokenKey, {
      httpOnly: true,
      secure: AUTH_CONSTANTS.cookies.secure,
      sameSite: AUTH_CONSTANTS.cookies.sameSite,
      path: AUTH_CONSTANTS.cookies.accessTokenPath,
    });
    expect(res.clearCookie).toHaveBeenNthCalledWith(2, AUTH_CONSTANTS.cookies.refreshTokenKey, {
      httpOnly: true,
      secure: AUTH_CONSTANTS.cookies.secure,
      sameSite: AUTH_CONSTANTS.cookies.sameSite,
      path: AUTH_CONSTANTS.cookies.refreshTokenPath,
    });
  });
});
