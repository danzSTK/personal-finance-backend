import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AuthProviderType, UserStatus } from '@/common/models/enums';
import { isValidUserFirstName } from '@/common/utils/user-first-name.util';
import { User } from '@/modules/users/domain/entities/user.entity';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { FindUserByEmailUseCase } from '@/modules/users/application/use-cases/find-by-user-email/find-user-by-email.use-case';
import { CreateUserUseCase } from '@/modules/users/application/use-cases/create-user/create-user.use-case';
import { AccountLinkRequiredError, GoogleEmailNotVerifiedError } from '@/modules/auth/application/errors';
import { type OAuthCallbackUseCaseDto } from './oauth-callback.dto';

@Injectable()
export class OAuthCallbackUseCase {
  constructor(
    private readonly findUserByEmailUseCase: FindUserByEmailUseCase,
    private readonly createUserUseCase: CreateUserUseCase,
    private readonly userRepository: IUserRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async execute(data: OAuthCallbackUseCaseDto): Promise<User> {
    const { googleId, emails, name } = data;

    const existingUser = await this.userRepository.findByAuthProvider(AuthProviderType.GOOGLE, googleId);

    if (existingUser) {
      return existingUser;
    }

    const email = emails.find(candidate => candidate.verified)?.value;

    if (!email) {
      throw new GoogleEmailNotVerifiedError();
    }

    return this.dataSource.transaction(async manager => {
      const user = await this.findUserByEmailUseCase.execute(email, { manager });

      if (user) {
        throw new AccountLinkRequiredError();
      }

      const [givenName, ...rest] = name.split(' ');
      // `displayName` do Google é texto livre: só vira `firstName` se respeitar a allowlist; senão a conta nasce sem
      // primeiro nome (PENDING_PROFILE) em vez de rejeitar o login.
      const firstName = isValidUserFirstName(givenName) ? givenName.trim() : undefined;

      return this.createUserUseCase.execute(
        {
          email,
          firstName,
          lastName: rest.join(' ') || '',
          status: UserStatus.PENDING_PROFILE,
          authProviders: [
            {
              provider: AuthProviderType.GOOGLE,
              providerUserId: googleId,
              passwordHash: null,
            },
          ],
        },
        { manager },
      );
    });
  }
}
