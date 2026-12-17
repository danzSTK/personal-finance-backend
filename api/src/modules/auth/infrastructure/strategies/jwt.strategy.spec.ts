import { Email } from '@/common/domain/value-objects/email.value-object';
import { UserStatus } from '@/common/models/enums';
import { AuthRequest } from '@/common/models/interfaces/auth-request.interface';
import { JwtTokenType } from '@/modules/auth/domain/constants/jwt-token-type.constants';
import { ISessionRepository } from '@/modules/auth/domain/repositories/session.repository.interface';
import { JwtStrategy } from '@/modules/auth/infrastructure/strategies/jwt.strategy';
import { JwtPayloadDto } from '@/modules/auth/presentation/dto/jwt-payload.dto';
import { FindUserByIdUseCase } from '@/modules/users/application/use-cases/find-user-by-id/find-user-by-id.use-case';
import { User } from '@/modules/users/domain/entities/user.entity';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { JwtAuthRejectionException, JwtAuthRejectionReason } from '@/shared/auth/jwt-auth-rejection';
import { randomUUID } from 'node:crypto';

describe('JwtStrategy', () => {
  const userId = randomUUID();
  const payload: JwtPayloadDto = {
    typ: JwtTokenType.ACCESS,
    sub: userId,
    jti: randomUUID(),
    email: 'user@example.com',
    status: UserStatus.ACTIVE,
    credentialVersion: 2,
  };
  const buildUser = (status: UserStatus = UserStatus.ACTIVE): User =>
    User.reconstitute(
      {
        userName: null,
        firstName: null,
        lastName: null,
        email: Email.reconstitute('user@example.com'),
        status,
        avatarAssetId: null,
        authProviders: [],
        credentialVersion: 2,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      userId,
    );
  const user = buildUser();
  let strategy: JwtStrategy;
  let request: AuthRequest;
  let findUserByIdUseCase: jest.Mocked<FindUserByIdUseCase>;
  let userRepository: jest.Mocked<IUserRepository>;
  let sessionRepository: jest.Mocked<ISessionRepository>;

  beforeEach(() => {
    findUserByIdUseCase = {
      execute: jest.fn().mockResolvedValue(user),
    } as unknown as jest.Mocked<FindUserByIdUseCase>;
    userRepository = {
      findCredentialVersionById: jest.fn().mockResolvedValue(2),
    } as unknown as jest.Mocked<IUserRepository>;
    sessionRepository = {
      isAccessTokenBlacklisted: jest.fn().mockResolvedValue(false),
    } as unknown as jest.Mocked<ISessionRepository>;
    strategy = new JwtStrategy(findUserByIdUseCase, userRepository, sessionRepository, {
      accessSecret: 'a'.repeat(32),
      refreshSecret: 'b'.repeat(32),
      accessExpiresIn: '15m',
      refreshExpiresIn: '7d',
      issuer: 'https://api.example.com',
    });
    request = {
      cookies: {},
    } as AuthRequest;
  });

  describe('validate', () => {
    it('accepts a matching access token and attaches the verified payload', async () => {
      await expect(strategy.validate(request, payload)).resolves.toBe(user);
      expect(request.authToken).toBe(payload);
    });

    it('accepts a legacy token without typ during DB-COMPAT-008 window', async () => {
      await expect(strategy.validate(request, { ...payload, typ: undefined })).resolves.toBe(user);
    });

    it.each([JwtTokenType.REFRESH, 'id', ''])(
      'rejects a token with invalid typ (%s) as INVALID_TOKEN_TYPE',
      async typ => {
        await expect(
          strategy.validate(request, { ...payload, typ: typ as JwtPayloadDto['typ'] }),
        ).rejects.toMatchObject({
          reason: JwtAuthRejectionReason.INVALID_TOKEN_TYPE,
        });
      },
    );

    it('rejects a token missing jti or sub as MISSING_REQUIRED_CLAIM', async () => {
      await expect(strategy.validate(request, { ...payload, jti: '' })).rejects.toMatchObject({
        reason: JwtAuthRejectionReason.MISSING_REQUIRED_CLAIM,
      });
      await expect(strategy.validate(request, { ...payload, sub: '' })).rejects.toMatchObject({
        reason: JwtAuthRejectionReason.MISSING_REQUIRED_CLAIM,
      });
    });

    it('rejects a blacklisted access token as TOKEN_REVOKED', async () => {
      sessionRepository.isAccessTokenBlacklisted.mockResolvedValue(true);

      await expect(strategy.validate(request, payload)).rejects.toMatchObject({
        reason: JwtAuthRejectionReason.TOKEN_REVOKED,
      });
    });

    it('accepts a legacy token without credentialVersion only while the database version is one', async () => {
      userRepository.findCredentialVersionById.mockResolvedValue(1);

      await expect(
        strategy.validate(request, {
          ...payload,
          credentialVersion: undefined,
        }),
      ).resolves.toBe(user);
    });

    it('rejects a token issued before the password change as CREDENTIAL_VERSION_MISMATCH', async () => {
      userRepository.findCredentialVersionById.mockResolvedValue(3);

      const error = await strategy.validate(request, payload).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(JwtAuthRejectionException);
      expect((error as JwtAuthRejectionException).reason).toBe(JwtAuthRejectionReason.CREDENTIAL_VERSION_MISMATCH);
    });

    it('rejects when user is not found as USER_NOT_FOUND', async () => {
      findUserByIdUseCase.execute.mockResolvedValue(null);

      await expect(strategy.validate(request, payload)).rejects.toMatchObject({
        reason: JwtAuthRejectionReason.USER_NOT_FOUND,
      });
    });

    it('rejects when user is blocked as USER_BLOCKED', async () => {
      findUserByIdUseCase.execute.mockResolvedValue(buildUser(UserStatus.BLOCKED));

      await expect(strategy.validate(request, payload)).rejects.toMatchObject({
        reason: JwtAuthRejectionReason.USER_BLOCKED,
      });
    });
  });
});
