import { Email } from '@/common/domain/value-objects/email.value-object';
import { DEFAULT_USER_TIMEZONE } from '@/common/models/constants';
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

    it('maps supported timezone from ORM entity and falls back to DEFAULT_USER_TIMEZONE when unsupported or missing', () => {
      const lisbonEntity = createOrmEntity({ timezone: 'Europe/Lisbon' });
      const unsupportedEntity = createOrmEntity({ timezone: 'Invalid/Zone' });
      const emptyEntity = createOrmEntity({ timezone: '' });

      expect(UserMapper.toDomain(lisbonEntity).timezone).toBe('Europe/Lisbon');
      expect(UserMapper.toDomain(unsupportedEntity).timezone).toBe(DEFAULT_USER_TIMEZONE);
      expect(UserMapper.toDomain(emptyEntity).timezone).toBe(DEFAULT_USER_TIMEZONE);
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
      expect(ormData.timezone).toBe(DEFAULT_USER_TIMEZONE);
    });

    it('persists custom supported timezone on toOrm', () => {
      const user = createDomainUser(null, 'America/New_York');

      const ormData = UserMapper.toOrm(user);

      expect(ormData.timezone).toBe('America/New_York');
    });

    it('omits lastChangelogSeenAt even when set on the domain aggregate', () => {
      const user = createDomainUser(new Date('2026-09-01T14:30:00.000Z'));

      const ormData = UserMapper.toOrm(user);

      expect('lastChangelogSeenAt' in ormData).toBe(false);
      expect(ormData).not.toHaveProperty('lastChangelogSeenAt');
    });
  });

  function createDomainUser(
    lastChangelogSeenAt: Date | null,
    timezone: User['timezone'] = DEFAULT_USER_TIMEZONE,
  ): User {
    return User.reconstitute(
      {
        email: Email.reconstitute('user@example.com'),
        userName: UserName.create('daniel_user'),
        firstName: 'Daniel',
        lastName: 'Silva',
        status: UserStatus.ACTIVE,
        avatarAssetId: null,
        timezone,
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
      timezone: DEFAULT_USER_TIMEZONE,
      credentialVersion: 1,
      lastChangelogSeenAt: null,
      created_at: createdAt,
      updated_at: updatedAt,
      accounts: [],
      categories: [],
      assets: [],
      avatarAsset: null,
      transactions: [],
      budgets: [],
      authProviders: [],
      ...overrides,
    };
  }
});
