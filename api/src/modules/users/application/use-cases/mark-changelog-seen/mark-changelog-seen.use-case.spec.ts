/* eslint-disable @typescript-eslint/unbound-method */
import { Email } from '@/common/domain/value-objects/email.value-object';
import { UserStatus } from '@/common/models/enums';
import { UserNotFoundError } from '@/modules/users/application/errors';
import { MarkChangelogSeenUseCase } from '@/modules/users/application/use-cases/mark-changelog-seen/mark-changelog-seen.use-case';
import { User } from '@/modules/users/domain/entities/user.entity';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';

describe('MarkChangelogSeenUseCase', () => {
  const userId = '7959495d-7c8a-451d-b308-da032c20e615';
  let userRepository: jest.Mocked<IUserRepository>;
  let useCase: MarkChangelogSeenUseCase;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-09-01T14:30:00.000Z'));

    userRepository = {
      findById: jest.fn(),
      findByIdForUpdate: jest.fn(),
      findCredentialVersionById: jest.fn(),
      findByEmail: jest.fn(),
      findByUserName: jest.fn(),
      findByAuthProvider: jest.fn(),
      usernameAlreadyExists: jest.fn(),
      save: jest.fn(),
    } as unknown as jest.Mocked<IUserRepository>;

    useCase = new MarkChangelogSeenUseCase(userRepository);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const makeUser = (lastChangelogSeenAt: Date | null = null): User =>
    User.reconstitute(
      {
        userName: null,
        firstName: 'Daniel',
        lastName: 'Silva',
        email: Email.reconstitute('daniel@example.com'),
        status: UserStatus.ACTIVE,
        avatarAssetId: null,
        authProviders: [],
        lastChangelogSeenAt,
        createdAt: new Date('2026-08-01T10:00:00.000Z'),
        updatedAt: new Date('2026-08-01T10:00:00.000Z'),
      },
      userId,
    );

  it('marks the changelog as seen with the current server UTC time and persists the user', async () => {
    const user = makeUser(null);
    userRepository.findById.mockResolvedValue(user);
    userRepository.save.mockImplementation(saved => Promise.resolve(saved));

    const result = await useCase.execute({ userId });

    expect(result.lastChangelogSeenAt).toEqual(new Date('2026-09-01T14:30:00.000Z'));
    expect(userRepository.findById).toHaveBeenCalledWith(userId);
    expect(userRepository.save).toHaveBeenCalledWith(user);
  });

  it('is monotonic and preserves a future persisted timestamp', async () => {
    const futureTimestamp = new Date('2026-09-01T15:00:00.000Z');
    const user = makeUser(futureTimestamp);
    userRepository.findById.mockResolvedValue(user);
    userRepository.save.mockImplementation(saved => Promise.resolve(saved));

    const result = await useCase.execute({ userId });

    expect(result.lastChangelogSeenAt).toEqual(futureTimestamp);
    expect(userRepository.save).toHaveBeenCalledWith(user);
  });

  it('throws UserNotFoundError when the authenticated user no longer exists', async () => {
    userRepository.findById.mockResolvedValue(null);

    await expect(useCase.execute({ userId })).rejects.toThrow(UserNotFoundError);
    expect(userRepository.save).not.toHaveBeenCalled();
  });
});
