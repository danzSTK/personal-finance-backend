/* eslint-disable @typescript-eslint/unbound-method */
import { UserStatus } from '@/common/models/enums';
import { GenerateTokenUseCase } from '@/modules/auth/application/use-cases/generate-token/generate-token.use-case';
import { JwtTokenType } from '@/modules/auth/domain/constants/jwt-token-type.constants';
import { SessionConsumptionResult } from '@/modules/auth/domain/constants/session-consumption.constants';
import { ISessionRepository } from '@/modules/auth/domain/repositories/session.repository.interface';
import { JwtPayloadDto } from '@/modules/auth/presentation/dto/jwt-payload.dto';
import { JwtService } from '@nestjs/jwt';

describe('GenerateTokenUseCase', () => {
  const sessionMetadata = {
    browser: 'Browser',
    os: 'OS',
    device: 'Desktop',
    ip: '203.0.113.10',
    location: 'Fortaleza',
    loginAt: '2026-07-30T12:00:00.000Z',
  };
  const input = {
    userId: '70a2a29c-8195-48a0-87c1-5fe6b99ef24a',
    email: 'user@example.com',
    status: UserStatus.ACTIVE,
    credentialVersion: 4,
    sessionMetadata,
  };

  let sign: jest.Mock;
  let sessionRepository: jest.Mocked<ISessionRepository>;
  let useCase: GenerateTokenUseCase;

  const signedPayloads = (): JwtPayloadDto[] => sign.mock.calls.map(([payload]) => payload as JwtPayloadDto);
  const signedOptions = (): Array<Record<string, unknown>> =>
    sign.mock.calls.map(([, options]) => options as Record<string, unknown>);

  beforeEach(() => {
    jest.clearAllMocks();
    sign = jest.fn().mockReturnValueOnce('access-token').mockReturnValueOnce('refresh-token');
    sessionRepository = {
      createSession: jest.fn(),
      rotateSession: jest.fn(),
    } as unknown as jest.Mocked<ISessionRepository>;
    useCase = new GenerateTokenUseCase(sessionRepository, { sign } as unknown as JwtService, {
      accessSecret: 'a'.repeat(32),
      refreshSecret: 'b'.repeat(32),
      accessExpiresIn: '15m',
      refreshExpiresIn: '7d',
      issuer: 'https://api.example.com',
    });
  });

  describe('execute', () => {
    it('embeds typ, credentialVersion, HS256 and issuer in both tokens and starts a new family for the refresh session', async () => {
      await expect(useCase.execute(input)).resolves.toEqual({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      });

      const [accessPayload, refreshPayload] = signedPayloads();
      const [accessOptions, refreshOptions] = signedOptions();

      expect(accessPayload.typ).toBe(JwtTokenType.ACCESS);
      expect(refreshPayload.typ).toBe(JwtTokenType.REFRESH);
      expect(accessPayload.credentialVersion).toBe(4);
      expect(refreshPayload.credentialVersion).toBe(4);
      expect(accessPayload.fid).toBeUndefined();
      expect(refreshPayload.fid).toEqual(expect.any(String));
      expect(accessOptions).toEqual(
        expect.objectContaining({
          algorithm: 'HS256',
          issuer: 'https://api.example.com',
          expiresIn: '15m',
        }),
      );
      expect(refreshOptions).toEqual(
        expect.objectContaining({
          secret: 'b'.repeat(32),
          algorithm: 'HS256',
          issuer: 'https://api.example.com',
          expiresIn: '7d',
        }),
      );
      expect(sessionRepository.createSession).toHaveBeenCalledTimes(1);
      expect(sessionRepository.createSession).toHaveBeenCalledWith(
        input.userId,
        refreshPayload.jti,
        refreshPayload.fid,
        sessionMetadata,
        7 * 24 * 60 * 60,
      );
    });
  });

  describe('rotate', () => {
    it('keeps the family of the presented token and persists the new jti inside it', async () => {
      sessionRepository.rotateSession.mockResolvedValue(SessionConsumptionResult.CONSUMED);

      await expect(useCase.rotate({ ...input, previousJti: 'old-jti', previousFamilyId: 'family-1' })).resolves.toEqual(
        {
          result: SessionConsumptionResult.CONSUMED,
          tokens: { accessToken: 'access-token', refreshToken: 'refresh-token' },
        },
      );

      const [accessPayload, refreshPayload] = signedPayloads();

      expect(accessPayload.typ).toBe(JwtTokenType.ACCESS);
      expect(refreshPayload.typ).toBe(JwtTokenType.REFRESH);
      expect(refreshPayload.fid).toBe('family-1');
      expect(refreshPayload.jti).not.toBe('old-jti');
      expect(sessionRepository.rotateSession).toHaveBeenCalledWith({
        userId: input.userId,
        previousJti: 'old-jti',
        newJti: refreshPayload.jti,
        familyId: 'family-1',
        legacyToken: false,
        metadata: sessionMetadata,
        ttlSeconds: 7 * 24 * 60 * 60,
      });
    });

    it('starts a new family when the presented token predates families', async () => {
      sessionRepository.rotateSession.mockResolvedValue(SessionConsumptionResult.CONSUMED);

      await useCase.rotate({ ...input, previousJti: 'old-jti', previousFamilyId: null });

      const refreshPayload = signedPayloads()[1];

      expect(refreshPayload.fid).toEqual(expect.any(String));
      expect(sessionRepository.rotateSession).toHaveBeenCalledWith(
        expect.objectContaining({ familyId: refreshPayload.fid, legacyToken: true }),
      );
    });

    it.each([SessionConsumptionResult.REPLAYED, SessionConsumptionResult.NOT_FOUND])(
      'does not hand out tokens when the rotation result is %s',
      async result => {
        sessionRepository.rotateSession.mockResolvedValue(result);

        await expect(
          useCase.rotate({ ...input, previousJti: 'old-jti', previousFamilyId: 'family-1' }),
        ).resolves.toEqual({
          result,
        });
      },
    );
  });
});
