import { ProcessRoles } from '@/common/models/constants/process-role.constants';
import {
  FORBIDDEN_PRODUCTION_SECRET_EXACT_VALUES,
  FORBIDDEN_PRODUCTION_SECRET_PREFIXES,
  getAuthSecretsConfigInvariantError,
  PRODUCTION_MIN_AUTH_SECRET_LENGTH,
} from '@/config/auth-secrets-env.schema';

describe('getAuthSecretsConfigInvariantError', () => {
  const validProductionConfig = {
    PROCESS_ROLE: ProcessRoles.API,
    NODE_ENV: 'production',
    JWT_ACCESS_SECRET: 'A'.repeat(PRODUCTION_MIN_AUTH_SECRET_LENGTH),
    JWT_REFRESH_SECRET: 'B'.repeat(PRODUCTION_MIN_AUTH_SECRET_LENGTH),
    PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET: 'C'.repeat(PRODUCTION_MIN_AUTH_SECRET_LENGTH),
  };

  const validNonProductionConfig = {
    PROCESS_ROLE: ProcessRoles.API,
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: 'container-smoke-access-secret-32-chars',
    JWT_REFRESH_SECRET: 'container-smoke-refresh-secret-32-chars',
    PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET: 'test-password-change-hmac-secret-32-characters',
  };

  it('accepts distinct high-entropy secrets in production', () => {
    expect(getAuthSecretsConfigInvariantError(validProductionConfig)).toBeNull();
  });

  it('accepts worker role without API authentication secrets even in production', () => {
    expect(
      getAuthSecretsConfigInvariantError({
        PROCESS_ROLE: ProcessRoles.WORKER,
        NODE_ENV: 'production',
      }),
    ).toBeNull();
  });

  it.each(['development', 'test'])('accepts 32-char distinct secrets and fixtures in %s', nodeEnv => {
    expect(
      getAuthSecretsConfigInvariantError({
        ...validNonProductionConfig,
        NODE_ENV: nodeEnv,
      }),
    ).toBeNull();
  });

  it.each(['production', 'development', 'test'])(
    'rejects identical JWT_ACCESS_SECRET and JWT_REFRESH_SECRET in %s (including whitespace padding)',
    nodeEnv => {
      const secret = 'X'.repeat(50);
      const error = getAuthSecretsConfigInvariantError({
        ...validProductionConfig,
        NODE_ENV: nodeEnv,
        JWT_ACCESS_SECRET: secret,
        JWT_REFRESH_SECRET: `  ${secret}  `,
      });

      expect(error).toContain('JWT_ACCESS_SECRET');
      expect(error).toContain('JWT_REFRESH_SECRET');
      expect(error).not.toContain(secret);
    },
  );

  it.each(['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET'] as const)(
    'rejects %s shorter than 43 trimmed characters in production without echoing secret material',
    key => {
      const shortSecret = `  ${'K'.repeat(42)}  `;
      const error = getAuthSecretsConfigInvariantError({
        ...validProductionConfig,
        [key]: shortSecret,
      });

      expect(error).toContain(key);
      expect(error).toContain('43');
      expect(error).not.toContain('KKKKK');
    },
  );

  it.each(['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET'] as const)(
    'rejects whitespace-padded %s shorter than 32 trimmed characters in non-production',
    key => {
      const paddedShortSecret = `   ${'M'.repeat(31)}   `;
      const error = getAuthSecretsConfigInvariantError({
        ...validNonProductionConfig,
        NODE_ENV: 'development',
        [key]: paddedShortSecret,
      });

      expect(error).toContain(key);
      expect(error).toContain('32');
      expect(error).not.toContain('MMMMM');
    },
  );

  it.each(FORBIDDEN_PRODUCTION_SECRET_PREFIXES)(
    'rejects production secret starting with placeholder prefix %s (case-insensitive) without echoing value',
    prefix => {
      const placeholderSecret = `${prefix.toUpperCase()}${'Z'.repeat(50)}`;
      const error = getAuthSecretsConfigInvariantError({
        ...validProductionConfig,
        JWT_ACCESS_SECRET: placeholderSecret,
      });

      expect(error).toContain('JWT_ACCESS_SECRET');
      expect(error).not.toContain(placeholderSecret);
      expect(error).not.toContain('ZZZZZ');
    },
  );

  it.each(FORBIDDEN_PRODUCTION_SECRET_EXACT_VALUES)(
    'rejects forbidden exact test default %s in production without echoing value',
    exactValue => {
      const error = getAuthSecretsConfigInvariantError({
        ...validProductionConfig,
        PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET: exactValue,
      });

      expect(error).toContain('PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET');
      expect(error).not.toContain(exactValue);
    },
  );

  it('rejects PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET equal to JWT_ACCESS_SECRET in production', () => {
    const error = getAuthSecretsConfigInvariantError({
      ...validProductionConfig,
      PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET: validProductionConfig.JWT_ACCESS_SECRET,
    });

    expect(error).toContain('PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET');
    expect(error).toContain('JWT_ACCESS_SECRET');
    expect(error).not.toContain(validProductionConfig.JWT_ACCESS_SECRET);
  });

  it('rejects PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET equal to JWT_REFRESH_SECRET in production', () => {
    const error = getAuthSecretsConfigInvariantError({
      ...validProductionConfig,
      PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET: validProductionConfig.JWT_REFRESH_SECRET,
    });

    expect(error).toContain('PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET');
    expect(error).toContain('JWT_REFRESH_SECRET');
    expect(error).not.toContain(validProductionConfig.JWT_REFRESH_SECRET);
  });
});
