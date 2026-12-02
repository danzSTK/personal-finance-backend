import Joi from 'joi';
import fiscalNotesConfig, {
  DEFAULT_FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS,
  DEFAULT_FISCAL_NOTES_CACHE_TTL_SECONDS,
  DEFAULT_FISCAL_NOTES_CB_COOLDOWN_SECONDS,
  DEFAULT_FISCAL_NOTES_CB_FAILURE_THRESHOLD,
  DEFAULT_FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES,
  DEFAULT_FISCAL_NOTES_HTTP_RETRY_BACKOFF_MS,
  DEFAULT_FISCAL_NOTES_HTTP_TIMEOUT_MS,
  DEFAULT_FISCAL_NOTES_RL_GLOBAL_PER_MINUTE,
  DEFAULT_FISCAL_NOTES_RL_USER_PER_HOUR,
  DEFAULT_FISCAL_NOTES_RL_USER_PER_MINUTE,
  DEFAULT_FISCAL_NOTES_SEFAZ_CE_BASE_URL,
  DEFAULT_FISCAL_NOTES_SEFAZ_PI_BASE_URL,
  fiscalNotesEnvSchema,
  parseFiscalNotesCooldownSecondsCsv,
} from './fiscal-notes.config';

describe('fiscalNotesConfig', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.FISCAL_NOTES_SEFAZ_CE_BASE_URL;
    delete process.env.FISCAL_NOTES_SEFAZ_PI_BASE_URL;
    delete process.env.FISCAL_NOTES_BR_RELAY_URL;
    delete process.env.FISCAL_NOTES_BR_RELAY_SECRET;
    delete process.env.FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS;
    delete process.env.FISCAL_NOTES_HTTP_TIMEOUT_MS;
    delete process.env.FISCAL_NOTES_HTTP_RETRY_BACKOFF_MS;
    delete process.env.FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES;
    delete process.env.FISCAL_NOTES_CACHE_TTL_SECONDS;
    delete process.env.FISCAL_NOTES_RL_USER_PER_MINUTE;
    delete process.env.FISCAL_NOTES_RL_USER_PER_HOUR;
    delete process.env.FISCAL_NOTES_RL_GLOBAL_PER_MINUTE;
    delete process.env.FISCAL_NOTES_CB_FAILURE_THRESHOLD;
    delete process.env.FISCAL_NOTES_CB_COOLDOWN_SECONDS;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('defaults', () => {
    it('returns safe defaults when environment variables are absent', () => {
      const config = fiscalNotesConfig();

      expect(config).toEqual({
        sefazCe: {
          baseUrl: DEFAULT_FISCAL_NOTES_SEFAZ_CE_BASE_URL,
        },
        sefazPi: {
          baseUrl: DEFAULT_FISCAL_NOTES_SEFAZ_PI_BASE_URL,
        },
        relay: {
          url: null,
          secret: null,
          timeoutOverheadMs: DEFAULT_FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS,
        },
        http: {
          timeoutMs: DEFAULT_FISCAL_NOTES_HTTP_TIMEOUT_MS,
          retryBackoffMs: DEFAULT_FISCAL_NOTES_HTTP_RETRY_BACKOFF_MS,
          maxResponseBytes: DEFAULT_FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES,
        },
        cache: {
          ttlSeconds: DEFAULT_FISCAL_NOTES_CACHE_TTL_SECONDS,
        },
        rateLimit: {
          userPerMinute: DEFAULT_FISCAL_NOTES_RL_USER_PER_MINUTE,
          userPerHour: DEFAULT_FISCAL_NOTES_RL_USER_PER_HOUR,
          globalPerMinute: DEFAULT_FISCAL_NOTES_RL_GLOBAL_PER_MINUTE,
        },
        circuitBreaker: {
          failureThreshold: DEFAULT_FISCAL_NOTES_CB_FAILURE_THRESHOLD,
          cooldownSeconds: [...DEFAULT_FISCAL_NOTES_CB_COOLDOWN_SECONDS],
        },
      });
    });
  });

  describe('environment values', () => {
    it('reads custom values and normalizes baseUrl and CSV cooldown list', () => {
      const relaySecret = 'relay-secret-with-at-least-32-chars-ok';
      process.env.FISCAL_NOTES_SEFAZ_CE_BASE_URL = 'https://nfce.sefaz.ce.gov.br///';
      process.env.FISCAL_NOTES_SEFAZ_PI_BASE_URL = 'https://www.sefaz.pi.gov.br///';
      process.env.FISCAL_NOTES_BR_RELAY_URL = 'https://danfy-sefaz-relay.vercel.app///';
      process.env.FISCAL_NOTES_BR_RELAY_SECRET = relaySecret;
      process.env.FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS = '2500';
      process.env.FISCAL_NOTES_HTTP_TIMEOUT_MS = '8000';
      process.env.FISCAL_NOTES_HTTP_RETRY_BACKOFF_MS = '500';
      process.env.FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES = '524288';
      process.env.FISCAL_NOTES_CACHE_TTL_SECONDS = '1800';
      process.env.FISCAL_NOTES_RL_USER_PER_MINUTE = '8';
      process.env.FISCAL_NOTES_RL_USER_PER_HOUR = '60';
      process.env.FISCAL_NOTES_RL_GLOBAL_PER_MINUTE = '80';
      process.env.FISCAL_NOTES_CB_FAILURE_THRESHOLD = '3';
      process.env.FISCAL_NOTES_CB_COOLDOWN_SECONDS = ' 30, 90 , 180 ';

      const config = fiscalNotesConfig();

      expect(config).toEqual({
        sefazCe: {
          baseUrl: 'https://nfce.sefaz.ce.gov.br',
        },
        sefazPi: {
          baseUrl: 'https://www.sefaz.pi.gov.br',
        },
        relay: {
          url: 'https://danfy-sefaz-relay.vercel.app',
          secret: relaySecret,
          timeoutOverheadMs: 2500,
        },
        http: {
          timeoutMs: 8000,
          retryBackoffMs: 500,
          maxResponseBytes: 524_288,
        },
        cache: {
          ttlSeconds: 1800,
        },
        rateLimit: {
          userPerMinute: 8,
          userPerHour: 60,
          globalPerMinute: 80,
        },
        circuitBreaker: {
          failureThreshold: 3,
          cooldownSeconds: [30, 90, 180],
        },
      });
    });

    it('falls back to defaults when optional values are blank or invalid CSV cooldown is provided', () => {
      process.env.FISCAL_NOTES_SEFAZ_CE_BASE_URL = '   ';
      process.env.FISCAL_NOTES_HTTP_TIMEOUT_MS = '   ';
      process.env.FISCAL_NOTES_CB_COOLDOWN_SECONDS = '60,4,120';

      const config = fiscalNotesConfig();

      expect(config.sefazCe.baseUrl).toBe(DEFAULT_FISCAL_NOTES_SEFAZ_CE_BASE_URL);
      expect(config.http.timeoutMs).toBe(DEFAULT_FISCAL_NOTES_HTTP_TIMEOUT_MS);
      expect(config.circuitBreaker.cooldownSeconds).toEqual([...DEFAULT_FISCAL_NOTES_CB_COOLDOWN_SECONDS]);
    });

    it('clamps FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES above 1 MB to DEFAULT_FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES', () => {
      process.env.FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES = '5242880';
      expect(fiscalNotesConfig().http.maxResponseBytes).toBe(DEFAULT_FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES);

      process.env.FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES = '1048577';
      expect(fiscalNotesConfig().http.maxResponseBytes).toBe(DEFAULT_FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES);
    });
  });

  describe('parseFiscalNotesCooldownSecondsCsv', () => {
    it('parses valid comma-separated positive integers >= 5', () => {
      expect(parseFiscalNotesCooldownSecondsCsv('5, 60, 120, 300')).toEqual([5, 60, 120, 300]);
    });

    it('returns null for empty, non-integer, negative, or values below 5', () => {
      expect(parseFiscalNotesCooldownSecondsCsv('')).toBeNull();
      expect(parseFiscalNotesCooldownSecondsCsv('   ')).toBeNull();
      expect(parseFiscalNotesCooldownSecondsCsv('60,,120')).toBeNull();
      expect(parseFiscalNotesCooldownSecondsCsv('60,abc')).toBeNull();
      expect(parseFiscalNotesCooldownSecondsCsv('60,12.5')).toBeNull();
      expect(parseFiscalNotesCooldownSecondsCsv('60,4')).toBeNull();
      expect(parseFiscalNotesCooldownSecondsCsv('-10,60')).toBeNull();
    });
  });

  describe('fiscalNotesEnvSchema', () => {
    const schema = Joi.object(fiscalNotesEnvSchema);

    it('applies safe defaults when all optional variables are omitted', () => {
      const result = schema.validate({});

      expect(result.error).toBeUndefined();
      expect(result.value).toEqual({
        FISCAL_NOTES_SEFAZ_CE_BASE_URL: DEFAULT_FISCAL_NOTES_SEFAZ_CE_BASE_URL,
        FISCAL_NOTES_SEFAZ_PI_BASE_URL: DEFAULT_FISCAL_NOTES_SEFAZ_PI_BASE_URL,
        FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS: DEFAULT_FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS,
        FISCAL_NOTES_HTTP_TIMEOUT_MS: DEFAULT_FISCAL_NOTES_HTTP_TIMEOUT_MS,
        FISCAL_NOTES_HTTP_RETRY_BACKOFF_MS: DEFAULT_FISCAL_NOTES_HTTP_RETRY_BACKOFF_MS,
        FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES: DEFAULT_FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES,
        FISCAL_NOTES_CACHE_TTL_SECONDS: DEFAULT_FISCAL_NOTES_CACHE_TTL_SECONDS,
        FISCAL_NOTES_RL_USER_PER_MINUTE: DEFAULT_FISCAL_NOTES_RL_USER_PER_MINUTE,
        FISCAL_NOTES_RL_USER_PER_HOUR: DEFAULT_FISCAL_NOTES_RL_USER_PER_HOUR,
        FISCAL_NOTES_RL_GLOBAL_PER_MINUTE: DEFAULT_FISCAL_NOTES_RL_GLOBAL_PER_MINUTE,
        FISCAL_NOTES_CB_FAILURE_THRESHOLD: DEFAULT_FISCAL_NOTES_CB_FAILURE_THRESHOLD,
        FISCAL_NOTES_CB_COOLDOWN_SECONDS: DEFAULT_FISCAL_NOTES_CB_COOLDOWN_SECONDS.join(','),
      });
    });

    it.each(['60,4,120', '60,abc', '60,,120', '0,60'])('rejects invalid CSV cooldown list %p', invalidCsv => {
      const result = schema.validate({
        FISCAL_NOTES_CB_COOLDOWN_SECONDS: invalidCsv,
      });

      expect(result.error?.message).toContain('FISCAL_NOTES_CB_COOLDOWN_SECONDS');
    });

    it('rejects out-of-range numeric bounds and unsupported URL schemes', () => {
      const result = schema.validate(
        {
          FISCAL_NOTES_SEFAZ_CE_BASE_URL: 'ftp://nfce.sefaz.ce.gov.br',
          FISCAL_NOTES_HTTP_TIMEOUT_MS: '500',
          FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES: '1024',
        },
        { abortEarly: false },
      );

      expect(result.error?.details.map(detail => detail.path[0])).toEqual(
        expect.arrayContaining([
          'FISCAL_NOTES_SEFAZ_CE_BASE_URL',
          'FISCAL_NOTES_HTTP_TIMEOUT_MS',
          'FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES',
        ]),
      );
    });

    it.each([1_048_577, 5_242_880])(
      'rejects FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES above 1 MB (%p)',
      oversizedMaxBytes => {
        const result = schema.validate({
          FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES: String(oversizedMaxBytes),
        });

        expect(result.error?.details.map(detail => detail.path[0])).toContain('FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES');
      },
    );

    it('accepts empty strings for both relay URL and secret (direct mode)', () => {
      const result = schema.validate({
        FISCAL_NOTES_BR_RELAY_URL: '',
        FISCAL_NOTES_BR_RELAY_SECRET: '   ',
      });

      expect(result.error).toBeUndefined();
      expect(result.value).not.toHaveProperty('FISCAL_NOTES_BR_RELAY_URL');
      expect(result.value).not.toHaveProperty('FISCAL_NOTES_BR_RELAY_SECRET');
    });

    it('accepts valid paired relay URL and secret with timeout overhead within bounds', () => {
      const result = schema.validate({
        FISCAL_NOTES_SEFAZ_PI_BASE_URL: 'https://www.sefaz.pi.gov.br',
        FISCAL_NOTES_BR_RELAY_URL: 'https://danfy-sefaz-relay.vercel.app',
        FISCAL_NOTES_BR_RELAY_SECRET: 'a'.repeat(32),
        FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS: '2500',
      });

      expect(result.error).toBeUndefined();
    });

    it('rejects FISCAL_NOTES_BR_RELAY_URL when FISCAL_NOTES_BR_RELAY_SECRET is missing or empty', () => {
      const missingSecret = schema.validate({
        FISCAL_NOTES_BR_RELAY_URL: 'https://danfy-sefaz-relay.vercel.app',
      });
      expect(missingSecret.error?.message).toContain('FISCAL_NOTES_BR_RELAY_SECRET');

      const emptySecret = schema.validate({
        FISCAL_NOTES_BR_RELAY_URL: 'https://danfy-sefaz-relay.vercel.app',
        FISCAL_NOTES_BR_RELAY_SECRET: '',
      });
      expect(emptySecret.error?.message).toContain('FISCAL_NOTES_BR_RELAY_SECRET');
    });

    it('rejects FISCAL_NOTES_BR_RELAY_SECRET when FISCAL_NOTES_BR_RELAY_URL is missing or empty', () => {
      const missingUrl = schema.validate({
        FISCAL_NOTES_BR_RELAY_SECRET: 'a'.repeat(32),
      });
      expect(missingUrl.error?.message).toContain('FISCAL_NOTES_BR_RELAY_URL');

      const emptyUrl = schema.validate({
        FISCAL_NOTES_BR_RELAY_URL: '   ',
        FISCAL_NOTES_BR_RELAY_SECRET: 'a'.repeat(32),
      });
      expect(emptyUrl.error?.message).toContain('FISCAL_NOTES_BR_RELAY_URL');
    });

    it('rejects short relay secret, invalid SEFAZ-PI/relay URL schemes, and out-of-range relay timeout overhead', () => {
      const result = schema.validate(
        {
          FISCAL_NOTES_SEFAZ_PI_BASE_URL: 'ftp://www.sefaz.pi.gov.br',
          FISCAL_NOTES_BR_RELAY_URL: 'ftp://relay.example.com',
          FISCAL_NOTES_BR_RELAY_SECRET: 'short-secret',
          FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS: '499',
        },
        { abortEarly: false },
      );

      expect(result.error?.details.map(detail => detail.path[0])).toEqual(
        expect.arrayContaining([
          'FISCAL_NOTES_SEFAZ_PI_BASE_URL',
          'FISCAL_NOTES_BR_RELAY_URL',
          'FISCAL_NOTES_BR_RELAY_SECRET',
          'FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS',
        ]),
      );

      const aboveMax = schema.validate({
        FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS: '5001',
      });
      expect(aboveMax.error?.details.map(detail => detail.path[0])).toContain(
        'FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS',
      );
    });
  });
});
