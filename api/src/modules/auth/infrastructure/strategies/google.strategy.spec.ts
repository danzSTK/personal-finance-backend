import { RedisService } from '@/database/redis/redis.service';
import googleOauthConfig from '@/config/google-oauth.config';
import { AccountLinkRequiredError, GoogleEmailNotVerifiedError } from '@/modules/auth/application/errors';
import { OAuthCallbackUseCase } from '@/modules/auth/application/use-cases/oauth-callback/oauth-callback.use-case';
import { User } from '@/modules/users/domain/entities/user.entity';
import { Test, TestingModule } from '@nestjs/testing';
import { Profile } from 'passport-google-oauth20';
import { GoogleStrategy } from './google.strategy';

describe('GoogleStrategy', () => {
  let strategy: GoogleStrategy;
  let oauthCallbackUseCase: { execute: jest.Mock };

  const buildProfile = (emails: unknown): Profile =>
    ({ id: 'google-user-id', displayName: 'Maria Silva', emails }) as unknown as Profile;

  beforeEach(async () => {
    jest.clearAllMocks();

    oauthCallbackUseCase = { execute: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GoogleStrategy,
        {
          provide: googleOauthConfig.KEY,
          useValue: {
            clientID: 'google-client-id',
            clientSecret: 'google-client-secret',
            callbackURL: 'http://localhost:3000/auth/google/callback',
            linkCallbackUri: 'http://localhost:3000/auth/providers/link/google/callback',
          },
        },
        { provide: OAuthCallbackUseCase, useValue: oauthCallbackUseCase },
        { provide: RedisService, useValue: {} },
      ],
    }).compile();

    strategy = module.get(GoogleStrategy);
  });

  describe('validate', () => {
    it('devolve o usuário em caso de sucesso', async () => {
      const user = { id: 'user-id' } as User;
      oauthCallbackUseCase.execute.mockResolvedValue(user);

      await expect(
        strategy.validate('access', 'refresh', buildProfile([{ value: 'maria@example.com', verified: true }])),
      ).resolves.toEqual({ success: true, user });
    });

    it('normaliza verified apenas quando é exatamente true e descarta entradas sem value', async () => {
      oauthCallbackUseCase.execute.mockResolvedValue({ id: 'user-id' });

      await strategy.validate(
        'access',
        'refresh',
        buildProfile([
          { value: 'true@example.com', verified: true },
          { value: 'false@example.com', verified: false },
          { value: 'truthy@example.com', verified: 'true' },
          { value: 'missing@example.com' },
          { value: '', verified: true },
          { verified: true },
        ]),
      );

      expect(oauthCallbackUseCase.execute).toHaveBeenCalledWith({
        googleId: 'google-user-id',
        name: 'Maria Silva',
        emails: [
          { value: 'true@example.com', verified: true },
          { value: 'false@example.com', verified: false },
          { value: 'truthy@example.com', verified: false },
          { value: 'missing@example.com', verified: false },
        ],
      });
    });

    it('envia lista vazia quando o perfil não tem e-mails', async () => {
      oauthCallbackUseCase.execute.mockResolvedValue({ id: 'user-id' });

      await strategy.validate('access', 'refresh', buildProfile(undefined));

      expect(oauthCallbackUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({ emails: [] }));
    });

    it('mapeia AccountLinkRequiredError para account_link_required', async () => {
      oauthCallbackUseCase.execute.mockRejectedValue(new AccountLinkRequiredError());

      await expect(strategy.validate('access', 'refresh', buildProfile([]))).resolves.toEqual({
        success: false,
        errorCode: 'account_link_required',
      });
    });

    it('mapeia GoogleEmailNotVerifiedError para google_email_not_verified', async () => {
      oauthCallbackUseCase.execute.mockRejectedValue(new GoogleEmailNotVerifiedError());

      await expect(strategy.validate('access', 'refresh', buildProfile([]))).resolves.toEqual({
        success: false,
        errorCode: 'google_email_not_verified',
      });
    });

    it('repassa erros desconhecidos', async () => {
      const failure = new Error('database unavailable');
      oauthCallbackUseCase.execute.mockRejectedValue(failure);

      await expect(strategy.validate('access', 'refresh', buildProfile([]))).rejects.toBe(failure);
    });
  });
});
