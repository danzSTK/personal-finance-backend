import { UserNotFoundError } from '@/modules/users/application/errors';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { Injectable } from '@nestjs/common';
import { MarkChangelogSeenInput, MarkChangelogSeenOutput } from './mark-changelog-seen.dto';

@Injectable()
export class MarkChangelogSeenUseCase {
  constructor(private readonly userRepository: IUserRepository) {}

  async execute(input: MarkChangelogSeenInput): Promise<MarkChangelogSeenOutput> {
    const seenAt = new Date();
    const lastChangelogSeenAt = await this.userRepository.markChangelogSeen(input.userId, seenAt);

    if (!lastChangelogSeenAt) {
      throw new UserNotFoundError();
    }

    return { lastChangelogSeenAt };
  }
}
