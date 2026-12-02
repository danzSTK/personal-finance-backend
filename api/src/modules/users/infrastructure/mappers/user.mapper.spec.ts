import { Email } from '@/common/domain/value-objects/email.value-object';
import { UserStatus } from '@/common/models/enums';
import { User } from '@/modules/users/domain/entities/user.entity';
import { UserName } from '@/modules/users/domain/value-objects/user-name.value-object';
import { UserMapper } from '@/modules/users/infrastructure/mappers/user.mapper';
import { UserOrmEntity } from '@/modules/users/infrastructure/persistence/user-orm-entity';

describe('UserMapper', () => {
  const userId = '85423f76-b2e0-4499-8b94-da58b1df6f74';
  const createdAt = new Date('2026-08-29T10:00:00.000Z');
  const updatedAt = new Date('2026-09-01T14:30:00.000Z');

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('toDomain', () => {
    it('maps lastChangelogSeenAt when a Date is persisted', () => {
      const seenAt = new Date('2026-09-01T14:30:00.000Z');
      const ormEntity = createOrmEntity({ lastChangelogSeenAt: seenAt });

      const user = UserMapper.toDomain(ormEntity);

      expect(user.id).toBe(userId);
      expect(user.lastChangelogSeenAt).toEqual(seenAt);
    });

    it('maps lastChangelogSeenAt as null when persisted as null or undefined', () => {
      const nullEntity = createOrmEntity({ lastChangelogSeenAt: null });
      const undefinedEntity = createOrmEntity({ lastChangelogSeenAt: undefined as unknown as Date | null });

      expect(UserMapper.toDomain(nullEntity).lastChangelogSeenAt).toBeNull();
      expect(UserMapper.toDomain(undefinedEntity).lastChangelogSeenAt).toBeNull();
    });
  });

  describe('toOrm', () => {
    it('omits lastChangelogSeenAt when null to avoid overwriting monotonic updates on generic saves', () => {
      const user = createDomainUser(null);

      const ormData = UserMapper.toOrm(user);

      expect('lastChangelogSeenAt' in ormData).toBe(false);
      expect(ormData).not.toHaveProperty('lastChangelogSeenAt');
      expect(ormData.email).toBe('user@example.com');
      expect(ormData.userName).toBe('daniel_user');
    });

    it('omits lastChangelogSeenAt even when set on the domain aggregate', () => {
      const user = createDomainUser(new Date('2026-09-01T14:30:00.000Z'));

      const ormData = UserMapper.toOrm(user);

      expect('lastChangelogSeenAt' in ormData).toBe(false);
      expect(ormData).not.toHaveProperty('lastChangelogSeenAt');
    });
  });

  function createDomainUser(lastChangelogSeenAt: Date | null): User {
    return User.reconstitute(
      {
        email: Email.reconstitute('user@example.com'),
        userName: UserName.create('daniel_user'),
        firstName: 'Daniel',
        lastName: 'Silva',
        status: UserStatus.ACTIVE,
        avatarAssetId: null,
        credentialVersion: 1,
        lastChangelogSeenAt,
        authProviders: [],
        createdAt,
        updatedAt,
      },
      userId,
    );
  }

  function createOrmEntity(overrides: Partial<UserOrmEntity> = {}): UserOrmEntity {
    return {
      id: userId,
      email: 'user@example.com',
      userName: 'daniel_user',
      firstName: 'Daniel',
      lastName: 'Silva',
      status: UserStatus.ACTIVE,
      avatarAssetId: null,
      credentialVersion: 1,
      lastChangelogSeenAt: null,
      created_at: createdAt,
      updated_at: updatedAt,
      accounts: [],
      categories: [],
      assets: [],
      avatarAsset: null,
      transactions: [],
      authProviders: [],
      ...overrides,
    };
  }
});
