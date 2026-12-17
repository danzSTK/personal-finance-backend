/* eslint-disable @typescript-eslint/unbound-method */
import { UserNotFoundError } from '@/modules/users/application/errors';
import { MarkChangelogSeenUseCase } from '@/modules/users/application/use-cases/mark-changelog-seen/mark-changelog-seen.use-case';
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
      findByIdWithCredentialsForUpdate: jest.fn(),
      findCredentialsByEmail: jest.fn(),
      findCredentialVersionById: jest.fn(),
      findByEmail: jest.fn(),
      findByUserName: jest.fn(),
      findByAuthProvider: jest.fn(),
      usernameAlreadyExists: jest.fn(),
      markChangelogSeen: jest.fn(),
      save: jest.fn(),
    } as unknown as jest.Mocked<IUserRepository>;

    useCase = new MarkChangelogSeenUseCase(userRepository);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('marks the changelog as seen atomically with the current server UTC time without loading or saving the full aggregate', async () => {
    const now = new Date('2026-09-01T14:30:00.000Z');
    userRepository.markChangelogSeen.mockResolvedValue(now);

    const result = await useCase.execute({ userId });

    expect(result.lastChangelogSeenAt).toEqual(now);
    expect(userRepository.markChangelogSeen).toHaveBeenCalledWith(userId, now);
    expect(userRepository.findById).not.toHaveBeenCalled();
    expect(userRepository.save).not.toHaveBeenCalled();
  });

  it('returns the monotonic preserved timestamp returned by the repository', async () => {
    const now = new Date('2026-09-01T14:30:00.000Z');
    const futureTimestamp = new Date('2026-09-01T15:00:00.000Z');
    userRepository.markChangelogSeen.mockResolvedValue(futureTimestamp);

    const result = await useCase.execute({ userId });

    expect(result.lastChangelogSeenAt).toEqual(futureTimestamp);
    expect(userRepository.markChangelogSeen).toHaveBeenCalledWith(userId, now);
    expect(userRepository.findById).not.toHaveBeenCalled();
    expect(userRepository.save).not.toHaveBeenCalled();
  });

  it('throws UserNotFoundError when markChangelogSeen returns null', async () => {
    userRepository.markChangelogSeen.mockResolvedValue(null);

    await expect(useCase.execute({ userId })).rejects.toThrow(UserNotFoundError);
    expect(userRepository.findById).not.toHaveBeenCalled();
    expect(userRepository.save).not.toHaveBeenCalled();
  });
});
