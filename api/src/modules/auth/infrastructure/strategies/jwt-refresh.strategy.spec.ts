import { UserStatus } from '@/common/models/enums';
import { JwtTokenType } from '@/modules/auth/domain/constants/jwt-token-type.constants';
import { JwtRefreshStrategy } from '@/modules/auth/infrastructure/strategies/jwt-refresh.strategy';
import { JwtPayloadDto } from '@/modules/auth/presentation/dto/jwt-payload.dto';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

describe('JwtRefreshStrategy', () => {
  const userId = randomUUID();
  const jti = randomUUID();
  const familyId = randomUUID();
  const payload: JwtPayloadDto = {
    typ: JwtTokenType.REFRESH,
    sub: userId,
    jti,
    fid: familyId,
    email: 'user@example.com',
    status: UserStatus.ACTIVE,
    credentialVersion: 2,
  };
  let strategy: JwtRefreshStrategy;
  let userRepository: jest.Mocked<IUserRepository>;

  beforeEach(() => {
    userRepository = {
      findCredentialVersionById: jest.fn().mockResolvedValue(2),
    } as unknown as jest.Mocked<IUserRepository>;
    strategy = new JwtRefreshStrategy(
      {
        accessSecret: 'a'.repeat(32),
        refreshSecret: 'b'.repeat(32),
        accessExpiresIn: '15m',
        refreshExpiresIn: '7d',
        issuer: 'https://api.example.com',
      },
      userRepository,
    );
  });

  describe('validate', () => {
    it('returns the rotation context for a current refresh token', async () => {
      await expect(strategy.validate(payload)).resolves.toEqual({
        id: userId,
        oldRefreshTokenJti: jti,
        familyId,
      });
    });

    it('accepts a legacy refresh token without typ during DB-COMPAT-008 window', async () => {
      await expect(strategy.validate({ ...payload, typ: undefined })).resolves.toEqual({
        id: userId,
        oldRefreshTokenJti: jti,
        familyId,
      });
    });

    it.each([JwtTokenType.ACCESS, 'id', ''])(
      'rejects a token with invalid typ (%s) even when signature and claims are valid',
      async typ => {
        await expect(strategy.validate({ ...payload, typ: typ as JwtPayloadDto['typ'] })).rejects.toBeInstanceOf(
          UnauthorizedException,
        );
      },
    );

    it('reports a token issued before families as legacy', async () => {
      await expect(strategy.validate({ ...payload, fid: undefined })).resolves.toEqual({
        id: userId,
        oldRefreshTokenJti: jti,
        familyId: null,
      });
    });

    it('rejects a refresh token without jti', async () => {
      await expect(
        strategy.validate({ ...payload, jti: undefined } as unknown as JwtPayloadDto),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects a refresh token issued before the password change', async () => {
      userRepository.findCredentialVersionById.mockResolvedValue(3);

      await expect(strategy.validate(payload)).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
