import { AuthProviderType } from '@/common/models/enums';
import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import { User } from '@/modules/users/domain/entities/user.entity';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { Email } from '@/common/domain/value-objects/email.value-object';
import { UserName } from '@/modules/users/domain/value-objects/user-name.value-object';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserMapper } from '../mappers/user.mapper';
import { UserOrmEntity } from './user-orm-entity';

@Injectable()
export class UserRepository implements IUserRepository {
  constructor(
    @InjectRepository(UserOrmEntity)
    private readonly userRepository: Repository<UserOrmEntity>,
  ) {}

  async findById(id: string, options?: IRepositoryOptions): Promise<User | null> {
    const repository = options?.manager ? options.manager.getRepository(UserOrmEntity) : this.userRepository;

    const userOrm = await repository.findOne({
      where: {
        id,
      },
      relations: ['authProviders'],
    });

    if (!userOrm) {
      return null;
    }

    const user = UserMapper.toDomain(userOrm);

    return user;
  }

  async findByIdForUpdate(id: string, options: Required<IRepositoryOptions>): Promise<User | null> {
    const repository = options.manager.getRepository(UserOrmEntity);
    const lockedUser = await repository.findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });

    if (!lockedUser) {
      return null;
    }

    const userWithProviders = await repository.findOne({
      where: { id },
      relations: ['authProviders'],
    });

    return userWithProviders ? UserMapper.toDomain(userWithProviders) : null;
  }

  async findByIdWithCredentialsForUpdate(id: string, options: Required<IRepositoryOptions>): Promise<User | null> {
    const repository = options.manager.getRepository(UserOrmEntity);
    const lockedUser = await repository.findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });

    if (!lockedUser) {
      return null;
    }

    const userWithCredentials = await this.credentialsQuery(repository).where('user.id = :id', { id }).getOne();

    return userWithCredentials ? UserMapper.toDomain(userWithCredentials) : null;
  }

  async findCredentialsByEmail(email: Email, options?: IRepositoryOptions): Promise<User | null> {
    const repository = options?.manager ? options.manager.getRepository(UserOrmEntity) : this.userRepository;
    const userOrm = await this.credentialsQuery(repository)
      .where('user.email = :email', { email: email.value })
      .getOne();

    return userOrm ? UserMapper.toDomain(userOrm) : null;
  }

  async findCredentialVersionById(id: string, options?: IRepositoryOptions): Promise<number | null> {
    const repository = options?.manager ? options.manager.getRepository(UserOrmEntity) : this.userRepository;
    const user = await repository.findOne({
      where: { id },
      select: {
        id: true,
        credentialVersion: true,
      },
    });

    return user?.credentialVersion ?? null;
  }

  async findByEmail(email: Email, options?: IRepositoryOptions): Promise<User | null> {
    const repository = options?.manager ? options.manager.getRepository(UserOrmEntity) : this.userRepository;

    const userOrm = await repository.findOne({
      where: {
        email: email.value,
      },
      relations: ['authProviders'],
    });

    if (!userOrm) {
      return null;
    }

    return UserMapper.toDomain(userOrm);
  }

  async findByUserName(userName: UserName, options?: IRepositoryOptions): Promise<User | null> {
    const repository = options?.manager ? options.manager.getRepository(UserOrmEntity) : this.userRepository;

    const userOrm = await repository.findOne({
      where: {
        userName: userName.value,
      },
      relations: ['authProviders'],
    });

    if (!userOrm) {
      return null;
    }

    const user = UserMapper.toDomain(userOrm);

    return user;
  }

  async findByAuthProvider(
    provider: AuthProviderType,
    providerUserId: string,
    options?: IRepositoryOptions,
  ): Promise<User | null> {
    const repository = options?.manager ? options.manager.getRepository(UserOrmEntity) : this.userRepository;

    const useOrm = await repository.findOne({
      where: {
        authProviders: {
          provider,
          providerUserId,
        },
      },
      relations: ['authProviders'],
    });

    if (!useOrm) {
      return null;
    }

    return UserMapper.toDomain(useOrm);
  }

  async usernameAlreadyExists(userName: UserName, options?: IRepositoryOptions): Promise<boolean> {
    const repository = options?.manager ? options.manager.getRepository(UserOrmEntity) : this.userRepository;

    const count = await repository.count({
      where: {
        userName: userName.value,
      },
    });

    return count > 0;
  }

  async markChangelogSeen(userId: string, seenAt: Date, options?: IRepositoryOptions): Promise<Date | null> {
    type ChangelogSeenRow = { last_changelog_seen_at: Date | string };
    type UpdateReturningResult = [ChangelogSeenRow[], number] | ChangelogSeenRow[];

    const queryable = options?.manager ?? this.userRepository;
    const rawResult: UpdateReturningResult = await queryable.query(
      `
        UPDATE "users"
        SET "last_changelog_seen_at" = CASE
          WHEN "last_changelog_seen_at" IS NULL OR "last_changelog_seen_at" < $2
            THEN $2
          ELSE "last_changelog_seen_at"
        END
        WHERE "id" = $1
        RETURNING "last_changelog_seen_at"
      `,
      [userId, seenAt],
    );

    // TypeORM PostgresQueryRunner returns `[rows, rowCount]` for UPDATE statements.
    const rows: ChangelogSeenRow[] = Array.isArray(rawResult[0]) ? rawResult[0] : (rawResult as ChangelogSeenRow[]);

    if (rows.length === 0) {
      return null;
    }

    const persisted = rows[0].last_changelog_seen_at;
    return persisted instanceof Date ? persisted : new Date(persisted);
  }

  private credentialsQuery(repository: Repository<UserOrmEntity>) {
    return repository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.authProviders', 'authProvider')
      .addSelect('authProvider.passwordHash');
  }

  async save(user: User, options?: IRepositoryOptions): Promise<User> {
    const repo = options?.manager ? options.manager.getRepository(UserOrmEntity) : this.userRepository;

    const userOrmData = UserMapper.toOrm(user);

    if (user.id) {
      userOrmData.id = user.id;
    }

    const saved = await repo.save(userOrmData);

    // TODO: Created by event domain pattern

    const savedFresh = await repo.findOne({
      where: { id: saved.id },
      relations: ['authProviders'],
    });

    return UserMapper.toDomain(savedFresh!);
  }
}
