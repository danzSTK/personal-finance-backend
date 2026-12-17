import { Injectable } from '@nestjs/common';
import { UserStatus } from '@/common/models/enums';
import { IHashService } from '@/common/models/interfaces';
import { User } from '@/modules/users/domain/entities/user.entity';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { Email } from '@/common/domain/value-objects/email.value-object';
import { type ValidateCredentialsUseCaseDto } from './validate-credentials.dto';

@Injectable()
export class ValidateCredentialsUseCase {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly hashService: IHashService,
  ) {}

  async execute(data: ValidateCredentialsUseCaseDto): Promise<User | null> {
    const { email, password } = data;

    const user = await this.userRepository.findCredentialsByEmail(Email.create(email));

    if (!user) {
      return null;
    }

    const credentialsProvider = user.getCredentialsAuthProvider();

    if (!credentialsProvider) {
      return null;
    }

    const isValid = await this.hashService.compare(password, credentialsProvider.passwordHash.value);

    if (!isValid) {
      return null;
    }

    if (user.status === UserStatus.BLOCKED) {
      return null;
    }

    return user;
  }
}
