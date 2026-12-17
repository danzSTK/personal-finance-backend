/* eslint-disable @typescript-eslint/unbound-method */
import { InvalidAccessTokenError, InvalidRefreshTokenError } from '@/modules/auth/application/errors';
import { LogoutUseCase } from '@/modules/auth/application/use-cases/logout/logout.use-case';
import { JwtTokenType } from '@/modules/auth/domain/constants/jwt-token-type.constants';
import { ISessionRepository } from '@/modules/auth/domain/repositories/session.repository.interface';
import { JwtService } from '@nestjs/jwt';

describe('LogoutUseCase', () => {
  const jwtConfiguration = {
    accessSecret: 'a'.repeat(32),
    refreshSecret: 'b'.repeat(32),
    accessExpiresIn: '15m',
    refreshExpiresIn: '7d',
    issuer: 'https://api.example.com',
  };

  let sessionRepository: jest.Mocked<ISessionRepository>;
  let jwtService: jest.Mocked<Pick<JwtService, 'decode' | 'verify'>>;
  let useCase: LogoutUseCase;

  beforeEach(() => {
    sessionRepository = {
      blacklistAccessToken: jest.fn().mockResolvedValue(undefined),
      revokeSession: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<ISessionRepository>;
    jwtService = {
      decode: jest.fn().mockReturnValue({
        jti: 'access-jti',
        sub: 'user-1',
        exp: Math.floor(Date.now() / 1000) + 300,
      }),
      verify: jest.fn().mockReturnValue({
        typ: JwtTokenType.REFRESH,
        jti: 'refresh-jti',
        sub: 'user-1',
      }),
    };
    useCase = new LogoutUseCase(sessionRepository, jwtService as unknown as JwtService, jwtConfiguration);
  });

  it('verifies refresh token with issuer and HS256, blacklists access token and revokes session', async () => {
    await expect(
      useCase.execute({
        userId: 'user-1',
        accessToken: 'access-jwt',
        refreshToken: 'refresh-jwt',
      }),
    ).resolves.toBe(true);

    expect(jwtService.verify).toHaveBeenCalledWith('refresh-jwt', {
      secret: jwtConfiguration.refreshSecret,
      issuer: jwtConfiguration.issuer,
      algorithms: ['HS256'],
      ignoreExpiration: true,
    });
    expect(sessionRepository.blacklistAccessToken).toHaveBeenCalledWith('access-jti', expect.any(Number));
    expect(sessionRepository.revokeSession).toHaveBeenCalledWith('user-1', 'refresh-jti');
  });

  it('accepts a legacy refresh token without typ during DB-COMPAT-008 window', async () => {
    jwtService.verify.mockReturnValue({
      jti: 'refresh-jti',
      sub: 'user-1',
    });

    await expect(
      useCase.execute({
        userId: 'user-1',
        accessToken: 'access-jwt',
        refreshToken: 'legacy-refresh-jwt',
      }),
    ).resolves.toBe(true);
    expect(sessionRepository.revokeSession).toHaveBeenCalledWith('user-1', 'refresh-jti');
  });

  it.each([JwtTokenType.ACCESS, 'id', ''])(
    'rejects a token with non-refresh typ (%s) without revoking or blacklisting',
    async typ => {
      jwtService.verify.mockReturnValue({
        typ,
        jti: 'access-jti',
        sub: 'user-1',
      });

      await expect(
        useCase.execute({
          userId: 'user-1',
          accessToken: 'access-jwt',
          refreshToken: 'wrong-typ-jwt',
        }),
      ).rejects.toBeInstanceOf(InvalidRefreshTokenError);
      expect(sessionRepository.blacklistAccessToken).not.toHaveBeenCalled();
      expect(sessionRepository.revokeSession).not.toHaveBeenCalled();
    },
  );

  it('rejects when access token cannot be decoded or lacks exp', async () => {
    jwtService.decode.mockReturnValue(null);

    await expect(
      useCase.execute({
        userId: 'user-1',
        accessToken: 'invalid-access',
        refreshToken: 'refresh-jwt',
      }),
    ).rejects.toBeInstanceOf(InvalidAccessTokenError);
  });

  it('rejects when refresh token verification fails or subject mismatches', async () => {
    jwtService.verify.mockImplementationOnce(() => {
      throw new Error('jwt issuer invalid');
    });

    await expect(
      useCase.execute({
        userId: 'user-1',
        accessToken: 'access-jwt',
        refreshToken: 'wrong-issuer-jwt',
      }),
    ).rejects.toBeInstanceOf(InvalidRefreshTokenError);

    jwtService.verify.mockReturnValueOnce({
      typ: JwtTokenType.REFRESH,
      jti: 'refresh-jti',
      sub: 'other-user',
    });

    await expect(
      useCase.execute({
        userId: 'user-1',
        accessToken: 'access-jwt',
        refreshToken: 'other-user-jwt',
      }),
    ).rejects.toBeInstanceOf(InvalidRefreshTokenError);
  });
});
