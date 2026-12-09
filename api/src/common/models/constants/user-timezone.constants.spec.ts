import {
  DEFAULT_USER_TIMEZONE,
  SUPPORTED_USER_TIMEZONES,
  USER_TIMEZONE_CATALOG,
  isSupportedUserTimezone,
  resolveSupportedUserTimezone,
} from '@/common/models/constants/user-timezone.constants';

describe('user-timezone.constants', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('catalog and defaults', () => {
    it('defines America/Sao_Paulo as DEFAULT_USER_TIMEZONE inside SUPPORTED_USER_TIMEZONES', () => {
      expect(DEFAULT_USER_TIMEZONE).toBe('America/Sao_Paulo');
      expect(SUPPORTED_USER_TIMEZONES).toContain(DEFAULT_USER_TIMEZONE);
    });

    it('contains all 11 supported IANA timezones in USER_TIMEZONE_CATALOG without duplicates', () => {
      expect(SUPPORTED_USER_TIMEZONES).toHaveLength(11);
      expect(new Set(SUPPORTED_USER_TIMEZONES).size).toBe(SUPPORTED_USER_TIMEZONES.length);
      expect(USER_TIMEZONE_CATALOG.map(option => option.value)).toEqual([...SUPPORTED_USER_TIMEZONES]);

      for (const option of USER_TIMEZONE_CATALOG) {
        expect(option.label.trim().length).toBeGreaterThan(0);
        expect(() => new Intl.DateTimeFormat('en-CA', { timeZone: option.value })).not.toThrow();
      }
    });
  });

  describe('isSupportedUserTimezone', () => {
    it('returns true for every supported timezone', () => {
      for (const timezone of SUPPORTED_USER_TIMEZONES) {
        expect(isSupportedUserTimezone(timezone)).toBe(true);
      }
    });

    it('returns false for empty, malformed, or unsupported timezones', () => {
      expect(isSupportedUserTimezone('')).toBe(false);
      expect(isSupportedUserTimezone('   ')).toBe(false);
      expect(isSupportedUserTimezone('America/Fortaleza')).toBe(false);
      expect(isSupportedUserTimezone('Invalid/Zone')).toBe(false);
      expect(isSupportedUserTimezone('America/Sao_Paulo ')).toBe(false);
      expect(isSupportedUserTimezone('america/sao_paulo')).toBe(false);
    });
  });

  describe('resolveSupportedUserTimezone', () => {
    it('returns the timezone when it belongs to SUPPORTED_USER_TIMEZONES', () => {
      for (const timezone of SUPPORTED_USER_TIMEZONES) {
        expect(resolveSupportedUserTimezone(timezone)).toBe(timezone);
      }
    });

    it('falls back to DEFAULT_USER_TIMEZONE for null, undefined, empty, or unsupported values', () => {
      expect(resolveSupportedUserTimezone(null)).toBe(DEFAULT_USER_TIMEZONE);
      expect(resolveSupportedUserTimezone(undefined)).toBe(DEFAULT_USER_TIMEZONE);
      expect(resolveSupportedUserTimezone('')).toBe(DEFAULT_USER_TIMEZONE);
      expect(resolveSupportedUserTimezone('   ')).toBe(DEFAULT_USER_TIMEZONE);
      expect(resolveSupportedUserTimezone('Europe/Paris')).toBe(DEFAULT_USER_TIMEZONE);
      expect(resolveSupportedUserTimezone('Invalid/Timezone')).toBe(DEFAULT_USER_TIMEZONE);
    });
  });
});
