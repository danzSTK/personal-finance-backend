import { UserNotFoundError } from '@/modules/users/application/errors';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { Injectable } from '@nestjs/common';
import { MarkChangelogSeenInput, MarkChangelogSeenOutput } from './mark-changelog-seen.dto';

@Injectable()
export class MarkChangelogSeenUseCase {
  constructor(private readonly userRepository: IUserRepository) {}

  async execute(input: MarkChangelogSeenInput): Promise<MarkChangelogSeenOutput> {
    const user = await this.userRepository.findById(input.userId);

    if (!user) {
      throw new UserNotFoundError();
    }

    const seenAt = new Date();
    user.markChangelogSeen(seenAt);

    const savedUser = await this.userRepository.save(user);

    return {
      lastChangelogSeenAt: savedUser.lastChangelogSeenAt ?? seenAt,
    };
  }
}
