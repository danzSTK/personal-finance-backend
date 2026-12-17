import { Test, TestingModule } from '@nestjs/testing';
import { Profile } from 'passport-google-oauth20';
import googleOauthConfig from '@/config/google-oauth.config';
import { RedisService } from '@/database/redis/redis.service';
import { AuthProviderLinkedToAnotherUserError } from '@/modules/auth/application/errors';
import { LinkGoogleProviderUseCase } from '@/modules/auth/application/use-cases/link-google-provider/link-google-provider.use-case';
import { GoogleLinkStrategy } from './google-link.strategy';
import { GoogleOAuthRequest } from './google-oauth-request.interface';
import { AuthProviderType } from '@/common/models/enums';

describe('GoogleLinkStrategy', () => {
  let strategy: GoogleLinkStrategy;
  let linkGoogleProviderUseCase: LinkGoogleProviderUseCase;

  const mockProfile = {
    id: 'google-user-id',
  } as Profile;

  const buildRequest = (googleLinkStateUserId?: string) => ({ googleLinkStateUserId }) as GoogleOAuthRequest;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GoogleLinkStrategy,
        {
          provide: googleOauthConfig.KEY,
          useValue: {
            clientID: 'google-client-id',
            clientSecret: 'google-client-secret',
            callbackURL: 'http://localhost:3000/auth/google/callback',
            linkCallbackUri: 'http://localhost:3000/auth/providers/link/google/callback',
          },
        },
        { provide: RedisService, useValue: {} },
        {
          provide: LinkGoogleProviderUseCase,
          useValue: {
            execute: jest.fn(),
          },
        },
      ],
    }).compile();

    strategy = module.get<GoogleLinkStrategy>(GoogleLinkStrategy);
    linkGoogleProviderUseCase = module.get<LinkGoogleProviderUseCase>(LinkGoogleProviderUseCase);
  });

  it('vincula o Google ao usuário validado pelo state store', async () => {
    const executeSpy = jest.spyOn(linkGoogleProviderUseCase, 'execute').mockResolvedValue(undefined);

    const result = await strategy.validate(buildRequest('user-id'), '', '', mockProfile);

    expect(executeSpy).toHaveBeenCalledWith({
      userId: 'user-id',
      googleId: 'google-user-id',
    });
    expect(result).toEqual({ success: true });
  });

  it('não vincula nada quando o state store não validou um usuário (invalid_state)', async () => {
    const executeSpy = jest.spyOn(linkGoogleProviderUseCase, 'execute');

    const result = await strategy.validate(buildRequest(), '', '', mockProfile);

    expect(executeSpy).not.toHaveBeenCalled();
    expect(result).toEqual({ success: false, errorCode: 'invalid_state' });
  });

  it('deve retornar google_provider_conflict quando o vínculo já existir', async () => {
    jest
      .spyOn(linkGoogleProviderUseCase, 'execute')
      .mockRejectedValue(new AuthProviderLinkedToAnotherUserError(AuthProviderType.GOOGLE));

    const result = await strategy.validate(buildRequest('user-id'), '', '', mockProfile);

    expect(result).toEqual({ success: false, errorCode: 'google_provider_conflict' });
  });
});
