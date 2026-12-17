/* eslint-disable @typescript-eslint/unbound-method */
import { Email } from '@/common/domain/value-objects/email.value-object';
import { UserStatus } from '@/common/models/enums';
import { InvalidRefreshTokenError, PotentialSessionHijackingError } from '@/modules/auth/application/errors';
import { GenerateTokenUseCase } from '@/modules/auth/application/use-cases/generate-token/generate-token.use-case';
import { RefreshTokensUseCase } from '@/modules/auth/application/use-cases/refresh-tokens/refresh-tokens.use-case';
import { SessionConsumptionResult } from '@/modules/auth/domain/constants/session-consumption.constants';
import { ISessionRepository } from '@/modules/auth/domain/repositories/session.repository.interface';
import { FindUserByIdUseCase } from '@/modules/users/application/use-cases/find-user-by-id/find-user-by-id.use-case';
import { User } from '@/modules/users/domain/entities/user.entity';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { ObservabilityLogEvents } from '@/shared/observability/constants/observability.constants';
import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';

describe('RefreshTokensUseCase', () => {
  const userId = randomUUID();
  const oldJti = randomUUID();
  const oldFamilyId = randomUUID();
  const sessionMetadata = {
    browser: 'Browser',
    os: 'OS',
    device: 'Desktop',
    ip: '203.0.113.10',
    location: 'Fortaleza',
    loginAt: '2026-07-30T12:00:00.000Z',
  };
  const manager = {} as EntityManager;
  const tokens = { accessToken: 'access', refreshToken: 'refresh' };

  let user: User;
  let lockedUser: User;
  let findUserById: jest.Mocked<FindUserByIdUseCase>;
  let userRepository: jest.Mocked<IUserRepository>;
  let sessionRepository: jest.Mocked<ISessionRepository>;
  let generateToken: jest.Mocked<GenerateTokenUseCase>;
  let dataSource: { transaction: jest.Mock };
  let useCase: RefreshTokensUseCase;

  const buildUser = (): User =>
    User.reconstitute(
      {
        userName: null,
        firstName: 'Ana',
        lastName: 'Silva',
        email: Email.reconstitute('ana@example.com'),
        status: UserStatus.ACTIVE,
        avatarAssetId: null,
        authProviders: [],
        credentialVersion: 3,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
      userId,
    );

  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    user = buildUser();
    lockedUser = buildUser();
    findUserById = { execute: jest.fn().mockResolvedValue(user) } as unknown as jest.Mocked<FindUserByIdUseCase>;
    userRepository = {
      findByIdForUpdate: jest.fn().mockResolvedValue(lockedUser),
      save: jest.fn(),
    } as unknown as jest.Mocked<IUserRepository>;
    sessionRepository = {
      revokeAllSessions: jest.fn(),
    } as unknown as jest.Mocked<ISessionRepository>;
    generateToken = { rotate: jest.fn() } as unknown as jest.Mocked<GenerateTokenUseCase>;
    dataSource = {
      transaction: jest
        .fn()
        .mockImplementation((callback: (m: EntityManager) => Promise<unknown>) => callback(manager)),
    };
    useCase = new RefreshTokensUseCase(
      dataSource as unknown as DataSource,
      findUserById,
      userRepository,
      sessionRepository,
      generateToken,
    );
  });

  describe('execute', () => {
    it('rotates the session and issues new tokens with the current credential version', async () => {
      generateToken.rotate.mockResolvedValue({ result: SessionConsumptionResult.CONSUMED, tokens });

      await expect(useCase.execute({ userId, oldJti, oldFamilyId, sessionMetadata })).resolves.toEqual(tokens);

      expect(generateToken.rotate).toHaveBeenCalledWith({
        userId,
        email: 'ana@example.com',
        status: UserStatus.ACTIVE,
        credentialVersion: 3,
        sessionMetadata,
        previousJti: oldJti,
        previousFamilyId: oldFamilyId,
      });
      expect(sessionRepository.revokeAllSessions).not.toHaveBeenCalled();
      expect(userRepository.save).not.toHaveBeenCalled();
    });

    it('treats a replayed token as hijacking: revokes every session and bumps the credential version', async () => {
      generateToken.rotate.mockResolvedValue({ result: SessionConsumptionResult.REPLAYED });

      await expect(useCase.execute({ userId, oldJti, oldFamilyId, sessionMetadata })).rejects.toBeInstanceOf(
        PotentialSessionHijackingError,
      );

      expect(sessionRepository.revokeAllSessions).toHaveBeenCalledWith(userId);
      expect(userRepository.findByIdForUpdate).toHaveBeenCalledWith(userId, { manager });
      expect(lockedUser.credentialVersion).toBe(4);
      expect(userRepository.save).toHaveBeenCalledWith(lockedUser, { manager });
      expect(warnSpy).toHaveBeenCalledWith({
        event: ObservabilityLogEvents.REFRESH_TOKEN_REPLAY_DETECTED,
        userId,
        familyId: oldFamilyId,
      });
    });

    it('rejects an expired or logged-out token without revoking other sessions', async () => {
      generateToken.rotate.mockResolvedValue({ result: SessionConsumptionResult.NOT_FOUND });

      await expect(useCase.execute({ userId, oldJti, oldFamilyId, sessionMetadata })).rejects.toBeInstanceOf(
        InvalidRefreshTokenError,
      );

      expect(sessionRepository.revokeAllSessions).not.toHaveBeenCalled();
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('passes a legacy token without family through to the rotation', async () => {
      generateToken.rotate.mockResolvedValue({ result: SessionConsumptionResult.CONSUMED, tokens });

      await expect(useCase.execute({ userId, oldJti, oldFamilyId: null, sessionMetadata })).resolves.toEqual(tokens);

      expect(generateToken.rotate).toHaveBeenCalledWith(expect.objectContaining({ previousFamilyId: null }));
    });

    it('rejects an unknown user before rotating any session', async () => {
      findUserById.execute.mockResolvedValue(null);

      await expect(useCase.execute({ userId, oldJti, oldFamilyId, sessionMetadata })).rejects.toBeInstanceOf(
        InvalidRefreshTokenError,
      );

      expect(generateToken.rotate).not.toHaveBeenCalled();
    });

    it('still reports the replay when the user row no longer exists', async () => {
      generateToken.rotate.mockResolvedValue({ result: SessionConsumptionResult.REPLAYED });
      userRepository.findByIdForUpdate.mockResolvedValue(null);

      await expect(useCase.execute({ userId, oldJti, oldFamilyId, sessionMetadata })).rejects.toBeInstanceOf(
        PotentialSessionHijackingError,
      );

      expect(sessionRepository.revokeAllSessions).toHaveBeenCalledWith(userId);
      expect(userRepository.save).not.toHaveBeenCalled();
    });
  });
});
