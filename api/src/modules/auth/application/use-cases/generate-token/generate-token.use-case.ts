import { Inject, Injectable } from '@nestjs/common';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { type ConfigType } from '@nestjs/config';
import ms, { StringValue } from 'ms';
import { randomUUID } from 'node:crypto';
import jwtConfig from '@/config/jwt.config';
import { JWT_SIGNING_ALGORITHM, JwtTokenType } from '@/modules/auth/domain/constants/jwt-token-type.constants';
import { ISessionRepository } from '@/modules/auth/domain/repositories/session.repository.interface';
import { SessionConsumptionResult } from '@/modules/auth/domain/constants/session-consumption.constants';
import {
  type GenerateTokenOutput,
  type GenerateTokenUseCaseInput,
  type RotateTokenOutput,
  type RotateTokenUseCaseInput,
} from './generate-token.dto';
import { type JwtPayloadDto } from '@/modules/auth/presentation/dto/jwt-payload.dto';

@Injectable()
export class GenerateTokenUseCase {
  constructor(
    private readonly sessionRepository: ISessionRepository,
    private readonly jwtService: JwtService,
    @Inject(jwtConfig.KEY)
    private readonly jwtConfiguration: ConfigType<typeof jwtConfig>,
  ) {}

  /** Issues the tokens of a new login: a new session in a new token family. */
  async execute(data: GenerateTokenUseCaseInput): Promise<GenerateTokenOutput> {
    const refreshJti = randomUUID();
    const familyId = randomUUID();
    const tokens = this.signTokens(data, refreshJti, familyId);

    await this.sessionRepository.createSession(
      data.userId,
      refreshJti,
      familyId,
      data.sessionMetadata,
      this.refreshTtlSeconds(),
    );

    return tokens;
  }

  /**
   * Rotates a refresh token: the new session replaces the presented one atomically inside the same family
   * (a legacy token without family starts one). Tokens are only returned when the rotation was accepted, so a
   * replayed or revoked token never leaves a second live session behind.
   */
  async rotate(data: RotateTokenUseCaseInput): Promise<RotateTokenOutput> {
    const { previousJti, previousFamilyId } = data;
    const refreshJti = randomUUID();
    const familyId = previousFamilyId ?? randomUUID();
    const tokens = this.signTokens(data, refreshJti, familyId);

    const result = await this.sessionRepository.rotateSession({
      userId: data.userId,
      previousJti,
      newJti: refreshJti,
      familyId,
      legacyToken: previousFamilyId === null,
      metadata: data.sessionMetadata,
      ttlSeconds: this.refreshTtlSeconds(),
    });

    if (result !== SessionConsumptionResult.CONSUMED) {
      return { result };
    }

    return { result, tokens };
  }

  private signTokens(data: GenerateTokenUseCaseInput, refreshJti: string, familyId: string): GenerateTokenOutput {
    const { userId, email, status, credentialVersion } = data;

    const accessTokenPayload: JwtPayloadDto = {
      typ: JwtTokenType.ACCESS,
      jti: randomUUID(),
      sub: userId,
      email,
      status,
      credentialVersion,
    };

    const refreshTokenPayload: JwtPayloadDto = {
      typ: JwtTokenType.REFRESH,
      jti: refreshJti,
      fid: familyId,
      sub: userId,
      email,
      status,
      credentialVersion,
    };

    const accessToken = this.jwtService.sign(accessTokenPayload, {
      algorithm: JWT_SIGNING_ALGORITHM,
      issuer: this.jwtConfiguration.issuer,
      expiresIn: this.jwtConfiguration.accessExpiresIn,
    } as JwtSignOptions);

    const refreshToken = this.jwtService.sign(refreshTokenPayload, {
      secret: this.jwtConfiguration.refreshSecret,
      algorithm: JWT_SIGNING_ALGORITHM,
      issuer: this.jwtConfiguration.issuer,
      expiresIn: `${this.jwtConfiguration.refreshExpiresIn}`,
    } as JwtSignOptions);

    return { accessToken, refreshToken };
  }

  private refreshTtlSeconds(): number {
    return this.getSeconds(this.jwtConfiguration.refreshExpiresIn as StringValue);
  }

  private getSeconds(time: StringValue | number): number {
    if (typeof time === 'number') {
      return time;
    }

    return Math.floor(ms(time) / 1000);
  }
}
