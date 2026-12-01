import { Email } from '@/common/domain/value-objects/email.value-object';
import { UserStatus } from '@/common/models/enums';
import { CacheKeys } from '@/common/utils/cache-keys.factory';
import { RedisService } from '@/database/redis/redis.service';
import { IUserCacheInvalidator } from '@/modules/users/application/ports/user-cache-invalidator.interface';
import { User } from '@/modules/users/domain/entities/user.entity';
import { CachedUserRepository } from '@/modules/users/infrastructure/persistence/cached-user.repository';
import { UserRepository } from '@/modules/users/infrastructure/persistence/user.repository';
import { EntityManager } from 'typeorm';

describe('CachedUserRepository', () => {
  const userId = '7959495d-7c8a-451d-b308-da032c20e615';
  let userRepository: jest.Mocked<Pick<UserRepository, 'findById' | 'save' | 'markChangelogSeen'>>;
  let cache: jest.Mocked<Pick<RedisService, 'get' | 'set' | 'del'>>;
  let cacheInvalidator: jest.Mocked<IUserCacheInvalidator>;
  let repository: CachedUserRepository;

  beforeEach(() => {
    userRepository = {
      findById: jest.fn(),
      save: jest.fn(),
      markChangelogSeen: jest.fn(),
    };
    cache = {
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
    };
    cacheInvalidator = {
      invalidate: jest.fn(),
    };

    repository = new CachedUserRepository(
      userRepository as unknown as UserRepository,
      cache as unknown as RedisService,
      cacheInvalidator,
    );
  });

  it('hydrates legacy v0.2.0 cached user payloads without lastChangelogSeenAt as null', async () => {
    cache.get.mockResolvedValue({
      id: userId,
      email: 'user@example.com',
      userName: 'daniel',
      firstName: 'Daniel',
      lastName: 'Silva',
      status: UserStatus.ACTIVE,
      avatarAssetId: null,
      credentialVersion: 1,
      createdAt: '2026-08-01T10:00:00.000Z',
      updatedAt: '2026-08-01T10:00:00.000Z',
      authProviders: [],
    });

    const result = await repository.findById(userId);

    expect(result).not.toBeNull();
    expect(result?.lastChangelogSeenAt).toBeNull();
    expect(userRepository.findById).not.toHaveBeenCalled();
  });

  it('hydrates cached user payloads with lastChangelogSeenAt ISO string as Date', async () => {
    cache.get.mockResolvedValue({
      id: userId,
      email: 'user@example.com',
      userName: 'daniel',
      firstName: 'Daniel',
      lastName: 'Silva',
      status: UserStatus.ACTIVE,
      avatarAssetId: null,
      credentialVersion: 2,
      lastChangelogSeenAt: '2026-09-01T14:30:00.000Z',
      createdAt: '2026-08-01T10:00:00.000Z',
      updatedAt: '2026-09-01T14:30:00.000Z',
      authProviders: [],
    });

    const result = await repository.findById(userId);

    expect(result?.lastChangelogSeenAt).toEqual(new Date('2026-09-01T14:30:00.000Z'));
  });

  it('serializes lastChangelogSeenAt when populating cache after a miss', async () => {
    const seenAt = new Date('2026-09-01T14:30:00.000Z');
    const user = User.reconstitute(
      {
        email: Email.reconstitute('user@example.com'),
        userName: null,
        firstName: 'Daniel',
        lastName: 'Silva',
        status: UserStatus.ACTIVE,
        avatarAssetId: null,
        credentialVersion: 1,
        lastChangelogSeenAt: seenAt,
        createdAt: new Date('2026-08-01T10:00:00.000Z'),
        updatedAt: seenAt,
        authProviders: [],
      },
      userId,
    );
    cache.get.mockResolvedValue(null);
    userRepository.findById.mockResolvedValue(user);

    const result = await repository.findById(userId);

    expect(result?.lastChangelogSeenAt).toEqual(seenAt);
    expect(cache.set).toHaveBeenCalledWith(
      CacheKeys.users.byId(userId),
      expect.objectContaining({
        id: userId,
        lastChangelogSeenAt: seenAt.toISOString(),
      }),
      expect.any(Number),
    );
  });

  describe('markChangelogSeen', () => {
    it('delegates to userRepository and invalidates users:id cache without rewriting full snapshot', async () => {
      const seenAt = new Date('2026-09-01T14:30:00.000Z');
      const persistedAt = new Date('2026-09-01T14:35:00.000Z');
      userRepository.markChangelogSeen.mockResolvedValue(persistedAt);

      const result = await repository.markChangelogSeen(userId, seenAt);

      expect(result).toEqual(persistedAt);
      expect(userRepository.markChangelogSeen).toHaveBeenCalledWith(userId, seenAt, undefined);
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.users.byId(userId));
      expect(cache.set).not.toHaveBeenCalled();
    });

    it('returns null and skips cache invalidation when user does not exist', async () => {
      const seenAt = new Date('2026-09-01T14:30:00.000Z');
      userRepository.markChangelogSeen.mockResolvedValue(null);

      const result = await repository.markChangelogSeen(userId, seenAt);

      expect(result).toBeNull();
      expect(cache.del).not.toHaveBeenCalled();
      expect(cache.set).not.toHaveBeenCalled();
    });

    it('propagates repository options such as manager to the inner repository', async () => {
      const seenAt = new Date('2026-09-01T14:30:00.000Z');
      const manager = {} as EntityManager;
      userRepository.markChangelogSeen.mockResolvedValue(seenAt);

      const result = await repository.markChangelogSeen(userId, seenAt, { manager });

      expect(result).toEqual(seenAt);
      expect(userRepository.markChangelogSeen).toHaveBeenCalledWith(userId, seenAt, { manager });
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.users.byId(userId));
    });
  });
});
