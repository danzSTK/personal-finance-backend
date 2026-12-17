import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';
import { type ConfigType } from '@nestjs/config';
import jwtConfig from '@/config/jwt.config';
import { type AuthRequest } from '@/common/models/interfaces/auth-request.interface';
import { JWT_SIGNING_ALGORITHM, JwtTokenType } from '@/modules/auth/domain/constants/jwt-token-type.constants';
import { type JwtPayloadDto } from '@/modules/auth/presentation/dto/jwt-payload.dto';
import { type RefreshStrategyResponse } from './refresh-strategy-response.interface';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(Strategy, 'jwt-refresh') {
  constructor(
    @Inject(jwtConfig.KEY)
    private readonly jwtConfiguration: ConfigType<typeof jwtConfig>,
    private readonly userRepository: IUserRepository,
  ) {
    super({
      jwtFromRequest: (req: AuthRequest) => {
        const token = req?.cookies?.refreshToken;

        if (!token || typeof token !== 'string' || token.trim() === '') {
          return null;
        }

        return token;
      },
      ignoreExpiration: false,
      secretOrKey: jwtConfiguration.refreshSecret,
      issuer: jwtConfiguration.issuer,
      algorithms: [JWT_SIGNING_ALGORITHM],
    });
  }

  /**
   * Validates only the token itself (signature, expiration, typ, jti, credential version) and extracts its family. Whether the session still
   * exists, was rotated or was revoked is decided once, atomically, by `RefreshTokensUseCase`.
   */
  async validate(payload: JwtPayloadDto): Promise<RefreshStrategyResponse> {
    if (payload.typ !== undefined && payload.typ !== JwtTokenType.REFRESH) {
      throw new UnauthorizedException('Invalid refresh token type');
    }

    const userId = payload.sub;
    const jti = payload.jti;

    if (!jti || !userId) {
      throw new UnauthorizedException('Token identifier (jti) missing');
    }

    const credentialVersion = await this.userRepository.findCredentialVersionById(userId);

    if (credentialVersion === null || (payload.credentialVersion ?? 1) !== credentialVersion) {
      throw new UnauthorizedException('Refresh token revoked or expired');
    }

    return {
      id: userId,
      oldRefreshTokenJti: jti,
      familyId: payload.fid ?? null,
    };
  }
}
