import { Email } from '@/common/domain/value-objects/email.value-object';
import { UserStatus } from '@/common/models/enums';
import { User } from '@/modules/users/domain/entities/user.entity';
import { randomUUID } from 'node:crypto';

describe('User changelog seen state', () => {
  const makeUser = (lastChangelogSeenAt?: Date | null): User =>
    User.reconstitute(
      {
        userName: null,
        firstName: null,
        lastName: null,
        email: Email.reconstitute('user@example.com'),
        status: UserStatus.ACTIVE,
        avatarAssetId: null,
        authProviders: [],
        lastChangelogSeenAt,
        createdAt: new Date('2026-08-29T10:00:00.000Z'),
        updatedAt: new Date('2026-08-29T10:00:00.000Z'),
      },
      randomUUID(),
    );

  it('defaults reconstituted users without lastChangelogSeenAt to null', () => {
    expect(makeUser().lastChangelogSeenAt).toBeNull();
  });

  it('records lastChangelogSeenAt and advances updatedAt when setting the first timestamp', () => {
    const user = makeUser(null);
    const seenAt = new Date('2026-08-30T15:00:00.000Z');

    user.markChangelogSeen(seenAt);

    expect(user.lastChangelogSeenAt).toEqual(seenAt);
    expect(user.updatedAt).toEqual(seenAt);
  });

  it('advances lastChangelogSeenAt when a newer instant is provided', () => {
    const initialSeenAt = new Date('2026-08-30T15:00:00.000Z');
    const laterSeenAt = new Date('2026-09-01T08:30:00.000Z');
    const user = makeUser(initialSeenAt);

    user.markChangelogSeen(laterSeenAt);

    expect(user.lastChangelogSeenAt).toEqual(laterSeenAt);
    expect(user.updatedAt).toEqual(laterSeenAt);
  });

  it('is monotonic and ignores equal or older timestamps', () => {
    const initialSeenAt = new Date('2026-09-01T12:00:00.000Z');
    const user = makeUser(initialSeenAt);
    const previousUpdatedAt = user.updatedAt;

    user.markChangelogSeen(new Date('2026-09-01T12:00:00.000Z'));
    user.markChangelogSeen(new Date('2026-09-01T11:59:59.000Z'));

    expect(user.lastChangelogSeenAt).toEqual(initialSeenAt);
    expect(user.updatedAt).toBe(previousUpdatedAt);
  });
});
