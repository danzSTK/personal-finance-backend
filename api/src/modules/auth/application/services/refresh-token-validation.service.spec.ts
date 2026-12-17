import { InvalidRefreshTokenError } from '@/modules/auth/application/errors';
import { RefreshTokenValidationService } from '@/modules/auth/application/services/refresh-token-validation.service';
import { JwtTokenType } from '@/modules/auth/domain/constants/jwt-token-type.constants';
import { JwtService } from '@nestjs/jwt';

describe('RefreshTokenValidationService', () => {
  const jwtConfiguration = {
    accessSecret: 'a'.repeat(32),
    refreshSecret: 'b'.repeat(32),
    accessExpiresIn: '15m',
    refreshExpiresIn: '7d',
    issuer: 'https://api.example.com',
  };

  let jwtService: jest.Mocked<Pick<JwtService, 'verify'>>;
  let service: RefreshTokenValidationService;

  beforeEach(() => {
    jwtService = {
      verify: jest.fn(),
    };
    service = new RefreshTokenValidationService(jwtService as unknown as JwtService, jwtConfiguration);
  });

  it('verifies with HS256 and returns jti for a valid refresh token', () => {
    jwtService.verify.mockReturnValue({ jti: 'session-jti', typ: JwtTokenType.REFRESH });

    expect(service.getSessionJti('valid-refresh-jwt')).toBe('session-jti');
    expect(jwtService.verify).toHaveBeenCalledWith('valid-refresh-jwt', {
      secret: jwtConfiguration.refreshSecret,
      issuer: jwtConfiguration.issuer,
      algorithms: ['HS256'],
    });
  });

  it('accepts a legacy refresh token without typ during DB-COMPAT-008 window', () => {
    jwtService.verify.mockReturnValue({ jti: 'legacy-jti' });

    expect(service.getSessionJti('legacy-refresh-jwt')).toBe('legacy-jti');
  });

  it.each([JwtTokenType.ACCESS, 'id', ''])('rejects a token with non-refresh typ (%s)', typ => {
    jwtService.verify.mockReturnValue({ jti: 'session-jti', typ });

    expect(() => service.getSessionJti('wrong-typ-jwt')).toThrow(InvalidRefreshTokenError);
  });

  it.each([undefined, null, '', '   ', 123])('rejects empty or non-string refresh tokens (%p)', rawToken => {
    expect(() => service.getSessionJti(rawToken)).toThrow(InvalidRefreshTokenError);
    expect(jwtService.verify).not.toHaveBeenCalled();
  });

  it('rejects when jwt verification throws', () => {
    jwtService.verify.mockImplementation(() => {
      throw new Error('invalid signature');
    });

    expect(() => service.getSessionJti('invalid-jwt')).toThrow(InvalidRefreshTokenError);
  });

  it('rejects when jti is missing from the payload', () => {
    jwtService.verify.mockReturnValue({ typ: JwtTokenType.REFRESH });

    expect(() => service.getSessionJti('no-jti-jwt')).toThrow(InvalidRefreshTokenError);
  });
});
