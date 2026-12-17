import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { FindUserByIdUseCase } from '@/modules/users/application/use-cases/find-user-by-id/find-user-by-id.use-case';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { SessionConsumptionResult } from '@/modules/auth/domain/constants/session-consumption.constants';
import { ISessionRepository } from '@/modules/auth/domain/repositories/session.repository.interface';
import { ObservabilityLogEvents } from '@/shared/observability/constants/observability.constants';
import { GenerateTokenUseCase } from '../generate-token/generate-token.use-case';
import { type RefreshTokensUseCaseInput } from './refresh-tokens.dto';
import { GenerateTokenOutput } from '../generate-token/generate-token.dto';
import { InvalidRefreshTokenError, PotentialSessionHijackingError } from '@/modules/auth/application/errors';

@Injectable()
export class RefreshTokensUseCase {
  private readonly logger = new Logger(RefreshTokensUseCase.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly findUserByIdUseCase: FindUserByIdUseCase,
    private readonly userRepository: IUserRepository,
    private readonly sessionRepository: ISessionRepository,
    private readonly generateTokenUseCase: GenerateTokenUseCase,
  ) {}

  async execute(data: RefreshTokensUseCaseInput): Promise<GenerateTokenOutput> {
    const { userId, oldJti, oldFamilyId, sessionMetadata } = data;

    const user = await this.findUserByIdUseCase.execute(userId);

    if (!user) {
      throw new InvalidRefreshTokenError();
    }

    const rotation = await this.generateTokenUseCase.rotate({
      userId: user.id,
      email: user.email.value,
      status: user.status,
      credentialVersion: user.credentialVersion,
      sessionMetadata,
      previousJti: oldJti,
      previousFamilyId: oldFamilyId,
    });

    if (rotation.result === SessionConsumptionResult.NOT_FOUND) {
      throw new InvalidRefreshTokenError('Refresh token revoked or expired.');
    }

    if (rotation.result === SessionConsumptionResult.REPLAYED) {
      await this.revokeCompromisedSessions(userId, oldFamilyId);
      throw new PotentialSessionHijackingError();
    }

    return rotation.tokens;
  }

  /**
   * A refresh token that was already rotated has been presented again: either the legitimate client or whoever
   * copied the token holds a stale chain. Revokes every refresh session and family and invalidates the live access tokens
   * through `credential_version`, the same mechanism used by password changes.
   */
  private async revokeCompromisedSessions(userId: string, familyId: string | null): Promise<void> {
    this.logger.warn({ event: ObservabilityLogEvents.REFRESH_TOKEN_REPLAY_DETECTED, userId, familyId });

    await this.sessionRepository.revokeAllSessions(userId);

    await this.dataSource.transaction(async manager => {
      const lockedUser = await this.userRepository.findByIdForUpdate(userId, { manager });

      if (!lockedUser) {
        return;
      }

      lockedUser.incrementCredentialVersion(new Date());
      await this.userRepository.save(lockedUser, { manager });
    });
  }
}
