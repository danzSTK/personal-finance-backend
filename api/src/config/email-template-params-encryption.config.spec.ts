import { getEmailTemplateParamsEncryptionConfigInvariantError } from '@/config/config.module';
import notificationsConfig from '@/config/notifications.config';
import { randomBytes } from 'node:crypto';

const KEY = randomBytes(32).toString('base64');
const OTHER_KEY = randomBytes(32).toString('base64');

describe('Email template params encryption configuration', () => {
  describe('getEmailTemplateParamsEncryptionConfigInvariantError', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('accepts the disabled default without any key', () => {
      expect(getEmailTemplateParamsEncryptionConfigInvariantError({})).toBeNull();
      expect(
        getEmailTemplateParamsEncryptionConfigInvariantError({ EMAIL_TEMPLATE_PARAMS_ENCRYPTION_WRITE_ENABLED: false }),
      ).toBeNull();
    });

    it('requires a key when encrypted writes are enabled', () => {
      const error = getEmailTemplateParamsEncryptionConfigInvariantError({
        EMAIL_TEMPLATE_PARAMS_ENCRYPTION_WRITE_ENABLED: true,
      });

      expect(error).toContain('EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY is required');
    });

    it('accepts a valid 32-byte key with encrypted writes enabled', () => {
      expect(
        getEmailTemplateParamsEncryptionConfigInvariantError({
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_WRITE_ENABLED: true,
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY: KEY,
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY_ID: 'k1',
        }),
      ).toBeNull();
    });

    it.each([
      ['16 bytes', randomBytes(16).toString('base64')],
      ['64 bytes', randomBytes(64).toString('base64')],
      ['invalid base64', 'not base64!'],
    ])('rejects a key with %s without echoing it', (_name, key) => {
      const error = getEmailTemplateParamsEncryptionConfigInvariantError({
        EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY: key,
      });

      expect(error).toContain('32-byte');
      expect(error).not.toContain(key);
    });

    it.each(['K1', 'with space', 'a'.repeat(17), 'under_score'])('rejects key id %p', keyId => {
      expect(
        getEmailTemplateParamsEncryptionConfigInvariantError({
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY: KEY,
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY_ID: keyId,
        }),
      ).toContain('EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY_ID');
    });

    it('requires the previous key and its id together, valid and distinct from the current id', () => {
      const base = { EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY: KEY, EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY_ID: 'k2' };

      expect(
        getEmailTemplateParamsEncryptionConfigInvariantError({
          ...base,
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY: OTHER_KEY,
        }),
      ).toContain('configured together');
      expect(
        getEmailTemplateParamsEncryptionConfigInvariantError({
          ...base,
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY_ID: 'k1',
        }),
      ).toContain('configured together');
      expect(
        getEmailTemplateParamsEncryptionConfigInvariantError({
          ...base,
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY: 'short',
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY_ID: 'k1',
        }),
      ).toContain('PREVIOUS_KEY must be');
      expect(
        getEmailTemplateParamsEncryptionConfigInvariantError({
          ...base,
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY: OTHER_KEY,
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY_ID: 'k2',
        }),
      ).toContain('must differ');
      expect(
        getEmailTemplateParamsEncryptionConfigInvariantError({
          ...base,
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY: OTHER_KEY,
          EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY_ID: 'k1',
        }),
      ).toBeNull();
    });
  });

  describe('notificationsConfig.paramsEncryption', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv };
    });

    afterAll(() => {
      process.env = originalEnv;
    });

    it('defaults to disabled writes with key id k1 and no keys', () => {
      delete process.env.EMAIL_TEMPLATE_PARAMS_ENCRYPTION_WRITE_ENABLED;
      delete process.env.EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY;
      delete process.env.EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY_ID;
      delete process.env.EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY;
      delete process.env.EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY_ID;

      expect(notificationsConfig().paramsEncryption).toEqual({
        writeEnabled: false,
        key: undefined,
        keyId: 'k1',
        previousKey: undefined,
        previousKeyId: undefined,
      });
    });

    it('reads values from the environment treating empty strings as absent', () => {
      process.env.EMAIL_TEMPLATE_PARAMS_ENCRYPTION_WRITE_ENABLED = 'true';
      process.env.EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY = KEY;
      process.env.EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY_ID = 'k2';
      process.env.EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY = OTHER_KEY;
      process.env.EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY_ID = '';

      expect(notificationsConfig().paramsEncryption).toEqual({
        writeEnabled: true,
        key: KEY,
        keyId: 'k2',
        previousKey: OTHER_KEY,
        previousKeyId: undefined,
      });
    });
  });
});
