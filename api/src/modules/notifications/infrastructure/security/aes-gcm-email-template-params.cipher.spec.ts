import notificationsConfig from '@/config/notifications.config';
import { EmailTemplateParamsDecryptionError } from '@/modules/notifications/application/errors';
import { EmailTemplateParamsEnvelope } from '@/modules/notifications/domain/constants/email-message.constants';
import { AesGcmEmailTemplateParamsCipher } from '@/modules/notifications/infrastructure/security/aes-gcm-email-template-params.cipher';
import type { ConfigType } from '@nestjs/config';
import { randomBytes } from 'node:crypto';

const AAD = 'email-verification:1:verification_url';
const PLAINTEXT = 'https://app.danfy.com/verification-email?token=raw-token';

const newKey = (): string => randomBytes(32).toString('base64');

const makeCipher = (
  paramsEncryption: Partial<ConfigType<typeof notificationsConfig>['paramsEncryption']> = {},
): AesGcmEmailTemplateParamsCipher =>
  new AesGcmEmailTemplateParamsCipher({
    paramsEncryption: { writeEnabled: true, key: newKey(), keyId: 'k1', ...paramsEncryption },
  } as ConfigType<typeof notificationsConfig>);

const tamper = (envelope: string, index: number): string => {
  const parts = envelope.split(':');
  const target = parts[index];
  parts[index] = (target.startsWith('A') ? 'B' : 'A') + target.slice(1);

  return parts.join(':');
};

describe('AesGcmEmailTemplateParamsCipher', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('encrypt/decrypt', () => {
    it('round-trips a value into a versioned envelope that does not contain the plaintext', () => {
      const cipher = makeCipher();

      const envelope = cipher.encrypt(PLAINTEXT, AAD);

      expect(envelope.startsWith(EmailTemplateParamsEnvelope.PREFIX + 'k1:')).toBe(true);
      expect(envelope.split(':')).toHaveLength(6);
      expect(envelope).not.toContain('raw-token');
      expect(cipher.isEnvelope(envelope)).toBe(true);
      expect(cipher.decrypt(envelope, AAD)).toBe(PLAINTEXT);
    });

    it('uses a fresh IV for every call', () => {
      const cipher = makeCipher();

      expect(cipher.encrypt(PLAINTEXT, AAD)).not.toBe(cipher.encrypt(PLAINTEXT, AAD));
    });

    it('does not treat plaintext urls as envelopes', () => {
      const cipher = makeCipher();

      expect(cipher.isEnvelope(PLAINTEXT)).toBe(false);
      expect(cipher.isEnvelope(undefined)).toBe(false);
    });

    it.each([
      ['iv', 3],
      ['tag', 4],
      ['ciphertext', 5],
    ])('rejects a tampered %s', (_name, index) => {
      const cipher = makeCipher();
      const envelope = cipher.encrypt(PLAINTEXT, AAD);

      expect(() => cipher.decrypt(tamper(envelope, index), AAD)).toThrow(EmailTemplateParamsDecryptionError);
    });

    it('rejects an envelope moved to another field, template or version', () => {
      const cipher = makeCipher();
      const envelope = cipher.encrypt(PLAINTEXT, AAD);

      expect(() => cipher.decrypt(envelope, 'email-verification:1:support_url')).toThrow(
        EmailTemplateParamsDecryptionError,
      );
      expect(() => cipher.decrypt(envelope, 'welcome-email:1:verification_url')).toThrow(
        EmailTemplateParamsDecryptionError,
      );
      expect(() => cipher.decrypt(envelope, 'email-verification:2:verification_url')).toThrow(
        EmailTemplateParamsDecryptionError,
      );
    });

    it('rejects a different key with the same key id', () => {
      const envelope = makeCipher().encrypt(PLAINTEXT, AAD);

      expect(() => makeCipher().decrypt(envelope, AAD)).toThrow(EmailTemplateParamsDecryptionError);
    });

    it('rejects an unknown key id and malformed envelopes without echoing the input', () => {
      const cipher = makeCipher();
      const envelope = cipher.encrypt(PLAINTEXT, AAD);
      const malformed = [
        'enc:v1:k1',
        'enc:v1:k1:a:b',
        `${envelope}:extra`,
        'enc:v1:k1:::',
        'enc:v1:other:aXY:dGFn:Y2lwaGVy',
      ];

      for (const value of [envelope.replace('enc:v1:k1:', 'enc:v1:k9:'), ...malformed]) {
        const failure = (): string => cipher.decrypt(value, AAD);
        expect(failure).toThrow(EmailTemplateParamsDecryptionError);
        expect(failure).not.toThrow(value);
      }
    });

    it('fails to decrypt when no key is configured and refuses to encrypt', () => {
      const withKey = makeCipher();
      const envelope = withKey.encrypt(PLAINTEXT, AAD);
      const withoutKey = makeCipher({ key: undefined });

      expect(() => withoutKey.decrypt(envelope, AAD)).toThrow(EmailTemplateParamsDecryptionError);
      expect(() => withoutKey.encrypt(PLAINTEXT, AAD)).toThrow('not configured');
    });
  });

  describe('key rotation', () => {
    it('decrypts envelopes written with the previous key and writes with the current one', () => {
      const previousKey = newKey();
      const before = makeCipher({ key: previousKey, keyId: 'k1' });
      const legacyEnvelope = before.encrypt(PLAINTEXT, AAD);
      const rotated = makeCipher({ key: newKey(), keyId: 'k2', previousKey, previousKeyId: 'k1' });

      expect(rotated.decrypt(legacyEnvelope, AAD)).toBe(PLAINTEXT);
      expect(rotated.encrypt(PLAINTEXT, AAD).startsWith('enc:v1:k2:')).toBe(true);
    });
  });

  describe('key validation', () => {
    it.each([
      ['too short', randomBytes(16).toString('base64')],
      ['too long', randomBytes(33).toString('base64')],
      ['not base64', '%%%not-base64%%%'],
    ])('rejects a current key that is %s', (_name, key) => {
      expect(() => makeCipher({ key })).toThrow('32-byte');
    });

    it('rejects an invalid previous key', () => {
      expect(() => makeCipher({ previousKey: randomBytes(8).toString('base64'), previousKeyId: 'k0' })).toThrow(
        '32-byte',
      );
    });

    it('never includes key material in construction errors', () => {
      const secret = randomBytes(16).toString('base64');

      const construct = (): AesGcmEmailTemplateParamsCipher => makeCipher({ key: secret });

      expect(construct).toThrow('32-byte');
      expect(construct).not.toThrow(secret);
    });
  });
});
