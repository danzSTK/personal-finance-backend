import { UserStatus } from '@/common/models/enums/user-status.enum';
import { AuthRequest } from '@/common/models/interfaces/auth-request.interface';
import jwtConfig from '@/config/jwt.config';
import { JWT_SIGNING_ALGORITHM, JwtTokenType } from '@/modules/auth/domain/constants/jwt-token-type.constants';
import { ISessionRepository } from '@/modules/auth/domain/repositories/session.repository.interface';
import { type JwtPayloadDto } from '@/modules/auth/presentation/dto/jwt-payload.dto';
import { FindUserByIdUseCase } from '@/modules/users/application/use-cases/find-user-by-id/find-user-by-id.use-case';
import { User } from '@/modules/users/domain/entities/user.entity';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { JwtAuthRejectionException, JwtAuthRejectionReason } from '@/shared/auth/jwt-auth-rejection';
import { Inject, Injectable } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private readonly findUserByIdUseCase: FindUserByIdUseCase,
    private readonly userRepository: IUserRepository,
    private readonly sessionRepository: ISessionRepository,
    @Inject(jwtConfig.KEY)
    private readonly jwtConfiguration: ConfigType<typeof jwtConfig>,
  ) {
    super({
      jwtFromRequest: (request: AuthRequest) => {
        const token = request?.cookies?.accessToken;

        if (!token || typeof token !== 'string' || token.trim() === '') {
          return null;
        }

        return token;
      },
      ignoreExpiration: false,
      secretOrKey: jwtConfiguration.accessSecret,
      issuer: jwtConfiguration.issuer,
      algorithms: [JWT_SIGNING_ALGORITHM],
      passReqToCallback: true,
    });
  }

  async validate(request: AuthRequest, payload: JwtPayloadDto): Promise<User> {
    if (payload.typ !== undefined && payload.typ !== JwtTokenType.ACCESS) {
      throw new JwtAuthRejectionException(JwtAuthRejectionReason.INVALID_TOKEN_TYPE);
    }

    if (!payload.jti || !payload.sub) {
      throw new JwtAuthRejectionException(JwtAuthRejectionReason.MISSING_REQUIRED_CLAIM);
    }

    const isBlacklisted = await this.sessionRepository.isAccessTokenBlacklisted(payload.jti);

    if (isBlacklisted) {
      throw new JwtAuthRejectionException(JwtAuthRejectionReason.TOKEN_REVOKED);
    }

    const credentialVersion = await this.userRepository.findCredentialVersionById(payload.sub);

    if (credentialVersion === null || (payload.credentialVersion ?? 1) !== credentialVersion) {
      throw new JwtAuthRejectionException(JwtAuthRejectionReason.CREDENTIAL_VERSION_MISMATCH);
    }

    const user = await this.findUserByIdUseCase.execute(payload.sub);

    if (!user) {
      throw new JwtAuthRejectionException(JwtAuthRejectionReason.USER_NOT_FOUND);
    }

    if (user.status === UserStatus.BLOCKED) {
      throw new JwtAuthRejectionException(JwtAuthRejectionReason.USER_BLOCKED);
    }

    request.authToken = payload;
    return user;
  }
}
