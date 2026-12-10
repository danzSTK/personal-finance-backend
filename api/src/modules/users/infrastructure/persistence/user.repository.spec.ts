import { DEFAULT_USER_TIMEZONE } from '@/common/models/constants';
import { Email } from '@/common/domain/value-objects/email.value-object';
import { UserStatus } from '@/common/models/enums';
import { UserOrmEntity } from '@/modules/users/infrastructure/persistence/user-orm-entity';
import { UserRepository } from '@/modules/users/infrastructure/persistence/user.repository';
import { EntityManager, Repository } from 'typeorm';

describe('UserRepository', () => {
  describe('findByIdForUpdate', () => {
    it('locks the user row before loading its relations', async () => {
      const userId = '85423f76-b2e0-4499-8b94-da58b1df6f74';
      const user = createUserOrmEntity(userId);
      const findOne = jest
        .fn()
        .mockResolvedValueOnce(user)
        .mockResolvedValueOnce({ ...user, authProviders: [] });
      const repository = { findOne } as unknown as Repository<UserOrmEntity>;
      const manager = { getRepository: jest.fn().mockReturnValue(repository) } as unknown as EntityManager;
      const userRepository = new UserRepository(repository);

      const result = await userRepository.findByIdForUpdate(userId, { manager });

      expect(result?.id).toBe(userId);
      expect(findOne).toHaveBeenNthCalledWith(1, {
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      expect(findOne).toHaveBeenNthCalledWith(2, {
        where: { id: userId },
        relations: ['authProviders'],
      });
    });
  });

  describe('credentials queries', () => {
    function createQueryBuilderMock(result: UserOrmEntity | null) {
      const queryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(result),
      };

      return queryBuilder;
    }

    it('findCredentialsByEmail explicitly selects the password hash of the auth providers', async () => {
      const queryBuilder = createQueryBuilderMock(createUserOrmEntity('85423f76-b2e0-4499-8b94-da58b1df6f74'));
      const repository = {
        createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
      } as unknown as Repository<UserOrmEntity>;
      const userRepository = new UserRepository(repository);

      const result = await userRepository.findCredentialsByEmail(Email.reconstitute('user@example.com'));

      expect(result?.email.value).toBe('user@example.com');
      expect(queryBuilder.leftJoinAndSelect).toHaveBeenCalledWith('user.authProviders', 'authProvider');
      expect(queryBuilder.addSelect).toHaveBeenCalledWith('authProvider.passwordHash');
      expect(queryBuilder.where).toHaveBeenCalledWith('user.email = :email', { email: 'user@example.com' });
    });

    it('findCredentialsByEmail uses the transaction manager when provided', async () => {
      const queryBuilder = createQueryBuilderMock(null);
      const createQueryBuilder = jest.fn();
      const txCreateQueryBuilder = jest.fn().mockReturnValue(queryBuilder);
      const repository = { createQueryBuilder } as unknown as Repository<UserOrmEntity>;
      const txRepository = { createQueryBuilder: txCreateQueryBuilder } as unknown as Repository<UserOrmEntity>;
      const manager = { getRepository: jest.fn().mockReturnValue(txRepository) } as unknown as EntityManager;
      const userRepository = new UserRepository(repository);

      const result = await userRepository.findCredentialsByEmail(Email.reconstitute('user@example.com'), { manager });

      expect(result).toBeNull();
      expect(createQueryBuilder).not.toHaveBeenCalled();
      expect(txCreateQueryBuilder).toHaveBeenCalledTimes(1);
    });

    it('findByIdWithCredentialsForUpdate locks the user row before loading the hash', async () => {
      const userId = '85423f76-b2e0-4499-8b94-da58b1df6f74';
      const queryBuilder = createQueryBuilderMock(createUserOrmEntity(userId));
      const findOne = jest.fn().mockResolvedValue(createUserOrmEntity(userId));
      const repository = {
        findOne,
        createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
      } as unknown as Repository<UserOrmEntity>;
      const manager = { getRepository: jest.fn().mockReturnValue(repository) } as unknown as EntityManager;
      const userRepository = new UserRepository(repository);

      const result = await userRepository.findByIdWithCredentialsForUpdate(userId, { manager });

      expect(result?.id).toBe(userId);
      expect(findOne).toHaveBeenCalledWith({ where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      expect(queryBuilder.addSelect).toHaveBeenCalledWith('authProvider.passwordHash');
      expect(findOne.mock.invocationCallOrder[0]).toBeLessThan(queryBuilder.getOne.mock.invocationCallOrder[0]);
    });

    it('findByIdWithCredentialsForUpdate returns null without querying the hash when the user does not exist', async () => {
      const findOne = jest.fn().mockResolvedValue(null);
      const createQueryBuilder = jest.fn();
      const repository = { findOne, createQueryBuilder } as unknown as Repository<UserOrmEntity>;
      const manager = { getRepository: jest.fn().mockReturnValue(repository) } as unknown as EntityManager;
      const userRepository = new UserRepository(repository);

      const result = await userRepository.findByIdWithCredentialsForUpdate('missing', { manager });

      expect(result).toBeNull();
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });
  });

  describe('markChangelogSeen', () => {
    const userId = '85423f76-b2e0-4499-8b94-da58b1df6f74';
    const seenAt = new Date('2026-09-01T14:30:00.000Z');

    it('executes an atomic UPDATE restricted to last_changelog_seen_at with RETURNING and returns a Date instance', async () => {
      const persistedAt = new Date('2026-09-01T14:35:00.000Z');
      const query = jest.fn().mockResolvedValue([[{ last_changelog_seen_at: persistedAt }], 1]);
      const repository = { query } as unknown as Repository<UserOrmEntity>;
      const userRepository = new UserRepository(repository);

      const result = await userRepository.markChangelogSeen(userId, seenAt);

      expect(result).toEqual(persistedAt);
      expect(query).toHaveBeenCalledTimes(1);
      const [sql, params] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('UPDATE "users"');
      expect(sql).toContain('SET "last_changelog_seen_at" = CASE');
      expect(sql).toContain('RETURNING "last_changelog_seen_at"');
      expect(sql).not.toContain('avatar_asset_id');
      expect(sql).not.toContain('first_name');
      expect(params).toEqual([userId, seenAt]);
    });

    it('converts ISO string timestamps returned by the driver to Date', async () => {
      const query = jest.fn().mockResolvedValue([[{ last_changelog_seen_at: '2026-09-01T14:35:00.000Z' }], 1]);
      const repository = { query } as unknown as Repository<UserOrmEntity>;
      const userRepository = new UserRepository(repository);

      const result = await userRepository.markChangelogSeen(userId, seenAt);

      expect(result).toBeInstanceOf(Date);
      expect(result).toEqual(new Date('2026-09-01T14:35:00.000Z'));
    });

    it('uses options.manager when provided', async () => {
      const repoQuery = jest.fn();
      const managerQuery = jest.fn().mockResolvedValue([[{ last_changelog_seen_at: seenAt }], 1]);
      const repository = { query: repoQuery } as unknown as Repository<UserOrmEntity>;
      const manager = { query: managerQuery } as unknown as EntityManager;
      const userRepository = new UserRepository(repository);

      const result = await userRepository.markChangelogSeen(userId, seenAt, { manager });

      expect(result).toEqual(seenAt);
      expect(managerQuery).toHaveBeenCalledTimes(1);
      expect(repoQuery).not.toHaveBeenCalled();
    });

    it('returns null when no user row is updated', async () => {
      const query = jest.fn().mockResolvedValue([[], 0]);
      const repository = { query } as unknown as Repository<UserOrmEntity>;
      const userRepository = new UserRepository(repository);

      const result = await userRepository.markChangelogSeen(userId, seenAt);

      expect(result).toBeNull();
    });
  });

  function createUserOrmEntity(id: string): UserOrmEntity {
    return {
      id,
      email: 'user@example.com',
      userName: null,
      firstName: null,
      lastName: null,
      status: UserStatus.ACTIVE,
      avatarAssetId: null,
      timezone: DEFAULT_USER_TIMEZONE,
      credentialVersion: 1,
      lastChangelogSeenAt: null,
      created_at: new Date(),
      updated_at: new Date(),
      accounts: [],
      categories: [],
      assets: [],
      avatarAsset: null,
      transactions: [],
      budgets: [],
      authProviders: [],
    };
  }
});
