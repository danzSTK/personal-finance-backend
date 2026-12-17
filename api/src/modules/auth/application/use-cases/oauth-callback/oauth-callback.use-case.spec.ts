import { Email } from '@/common/domain/value-objects/email.value-object';
import { AuthProviderType, UserStatus } from '@/common/models/enums';
import { AccountLinkRequiredError, GoogleEmailNotVerifiedError } from '@/modules/auth/application/errors';
import { CreateUserUseCase } from '@/modules/users/application/use-cases/create-user/create-user.use-case';
import { FindUserByEmailUseCase } from '@/modules/users/application/use-cases/find-by-user-email/find-user-by-email.use-case';
import { User } from '@/modules/users/domain/entities/user.entity';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { OAuthCallbackUseCase } from './oauth-callback.use-case';

describe('OAuthCallbackUseCase', () => {
  let useCase: OAuthCallbackUseCase;
  let findUserByEmailUseCase: { execute: jest.Mock };
  let createUserUseCase: { execute: jest.Mock };
  let userRepository: { findByAuthProvider: jest.Mock; save: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  const manager = {} as EntityManager;

  const googleId = 'google-user-id';
  const name = 'Maria da Silva';

  const buildUser = (status: UserStatus): User =>
    User.reconstitute(
      {
        userName: null,
        firstName: 'Maria',
        lastName: 'Silva',
        email: Email.reconstitute('maria@example.com'),
        status,
        avatarAssetId: null,
        authProviders: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      'user-id',
    );

  beforeEach(async () => {
    jest.clearAllMocks();

    findUserByEmailUseCase = { execute: jest.fn().mockResolvedValue(null) };
    createUserUseCase = { execute: jest.fn() };
    userRepository = { findByAuthProvider: jest.fn().mockResolvedValue(null), save: jest.fn() };
    dataSource = {
      transaction: jest.fn(async (callback: (manager: EntityManager) => Promise<unknown>) => callback(manager)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OAuthCallbackUseCase,
        { provide: FindUserByEmailUseCase, useValue: findUserByEmailUseCase },
        { provide: CreateUserUseCase, useValue: createUserUseCase },
        { provide: IUserRepository, useValue: userRepository },
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();

    useCase = module.get(OAuthCallbackUseCase);
  });

  describe('googleId já vinculado (RN-01)', () => {
    it.each([
      ['e-mail não verificado', [{ value: 'maria@example.com', verified: false }]],
      ['perfil sem e-mail', []],
    ])('autentica o usuário vinculado com %s', async (_label, emails) => {
      const linkedUser = buildUser(UserStatus.ACTIVE);
      userRepository.findByAuthProvider.mockResolvedValue(linkedUser);

      await expect(useCase.execute({ googleId, name, emails })).resolves.toBe(linkedUser);

      expect(userRepository.findByAuthProvider).toHaveBeenCalledWith(AuthProviderType.GOOGLE, googleId);
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(findUserByEmailUseCase.execute).not.toHaveBeenCalled();
      expect(userRepository.save).not.toHaveBeenCalled();
      expect(createUserUseCase.execute).not.toHaveBeenCalled();
    });
  });

  describe('e-mail verificado obrigatório (RN-02)', () => {
    it.each([
      ['perfil sem e-mail', []],
      ['apenas e-mails não verificados', [{ value: 'a@example.com', verified: false }]],
    ])('lança GoogleEmailNotVerifiedError sem abrir transação com %s', async (_label, emails) => {
      await expect(useCase.execute({ googleId, name, emails })).rejects.toBeInstanceOf(GoogleEmailNotVerifiedError);

      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(userRepository.save).not.toHaveBeenCalled();
      expect(createUserUseCase.execute).not.toHaveBeenCalled();
    });

    it('usa o primeiro e-mail verificado entre vários', async () => {
      createUserUseCase.execute.mockResolvedValue(buildUser(UserStatus.PENDING_PROFILE));

      await useCase.execute({
        googleId,
        name,
        emails: [
          { value: 'unverified@example.com', verified: false },
          { value: 'first-verified@example.com', verified: true },
          { value: 'second-verified@example.com', verified: true },
        ],
      });

      expect(findUserByEmailUseCase.execute).toHaveBeenCalledWith('first-verified@example.com', { manager });
      expect(createUserUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'first-verified@example.com' }),
        { manager },
      );
    });
  });

  describe('e-mail pertence a conta existente (RN-03)', () => {
    it.each([UserStatus.ACTIVE, UserStatus.PENDING_EMAIL_VERIFICATION, UserStatus.PENDING_PROFILE])(
      'lança AccountLinkRequiredError sem persistir nem vincular para conta %s',
      async status => {
        const existingUser = buildUser(status);
        const addAuthProviderSpy = jest.spyOn(existingUser, 'addAuthProvider');
        findUserByEmailUseCase.execute.mockResolvedValue(existingUser);

        await expect(
          useCase.execute({ googleId, name, emails: [{ value: 'maria@example.com', verified: true }] }),
        ).rejects.toBeInstanceOf(AccountLinkRequiredError);

        expect(addAuthProviderSpy).not.toHaveBeenCalled();
        expect(existingUser.authProviders).toHaveLength(0);
        expect(userRepository.save).not.toHaveBeenCalled();
        expect(createUserUseCase.execute).not.toHaveBeenCalled();
      },
    );
  });

  describe('e-mail verificado sem conta (RN-04)', () => {
    it('cria a conta PENDING_PROFILE com provider GOOGLE dentro da transação', async () => {
      const createdUser = buildUser(UserStatus.PENDING_PROFILE);
      createUserUseCase.execute.mockResolvedValue(createdUser);

      await expect(
        useCase.execute({ googleId, name, emails: [{ value: 'maria@example.com', verified: true }] }),
      ).resolves.toBe(createdUser);

      expect(createUserUseCase.execute).toHaveBeenCalledWith(
        {
          email: 'maria@example.com',
          firstName: 'Maria',
          lastName: 'da Silva',
          status: UserStatus.PENDING_PROFILE,
          authProviders: [{ provider: AuthProviderType.GOOGLE, providerUserId: googleId, passwordHash: null }],
        },
        { manager },
      );
      expect(userRepository.save).not.toHaveBeenCalled();
    });

    it.each([
      ['dígitos e símbolos', 'Maria2 http://golpe.com', undefined, 'http://golpe.com'],
      ['URL como primeiro token', 'http://golpe.com Silva', undefined, 'Silva'],
      ['apelido com ponto', 'M. Silva', undefined, 'Silva'],
      ['nome vazio', '', undefined, ''],
      ['primeiro token acima de 50 caracteres', `${'a'.repeat(51)} Silva`, undefined, 'Silva'],
    ])('cria a conta sem firstName quando o displayName tem %s', async (_label, displayName, firstName, lastName) => {
      createUserUseCase.execute.mockResolvedValue(buildUser(UserStatus.PENDING_PROFILE));

      await useCase.execute({
        googleId,
        name: displayName,
        emails: [{ value: 'maria@example.com', verified: true }],
      });

      expect(createUserUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({ firstName, lastName, status: UserStatus.PENDING_PROFILE }),
        { manager },
      );
    });
  });
});
