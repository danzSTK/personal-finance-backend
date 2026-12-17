import { BadRequestException } from '@nestjs/common';
import { AuthProvider, AuthProviderProps } from './auth-provider.entity';
import { USER_EMAIL_REGEX } from '@/common/models/constants';
import { HashedPassword } from '../value-objects/hashed-password.value-object';

export class CredentialsAuthProvider extends AuthProvider {
  protected validate(): void {
    if (this.props.passwordHash === null) {
      throw new BadRequestException('Password hash is required');
    }

    if (!USER_EMAIL_REGEX.test(this.props.providerUserId)) {
      throw new BadRequestException('Invalid email format');
    }
  }

  get passwordHash(): HashedPassword {
    if (!this.props.passwordHash) {
      throw new Error('Credentials password hash was not loaded; use a repository method that loads credentials');
    }

    return this.props.passwordHash;
  }

  changePasswordHash(passwordHash: HashedPassword, changedAt: Date): void {
    this.props.passwordHash = passwordHash;
    this.props.updatedAt = new Date(changedAt);
  }

  static create(props: AuthProviderProps, id: string): CredentialsAuthProvider {
    return new CredentialsAuthProvider(props, id);
  }
}
