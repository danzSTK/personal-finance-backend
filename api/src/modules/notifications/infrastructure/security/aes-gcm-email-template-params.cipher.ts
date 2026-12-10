import notificationsConfig, { decodeEmailTemplateParamsEncryptionKey } from '@/config/notifications.config';
import { EmailTemplateParamsDecryptionError } from '@/modules/notifications/application/errors';
import { EmailTemplateParamsCipher } from '@/modules/notifications/application/ports/email-template-params-cipher.port';
import { EmailTemplateParamsEnvelope } from '@/modules/notifications/domain/constants/email-message.constants';
import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const ENCODING = 'base64url';
const ENVELOPE_FIELDS_AFTER_PREFIX = 4;

interface CipherKey {
  id: string;
  material: Buffer;
}

@Injectable()
export class AesGcmEmailTemplateParamsCipher extends EmailTemplateParamsCipher {
  private readonly currentKey: CipherKey | null;
  private readonly keysById: ReadonlyMap<string, Buffer>;

  constructor(
    @Inject(notificationsConfig.KEY)
    notifications: ConfigType<typeof notificationsConfig>,
  ) {
    super();

    const { key, keyId, previousKey, previousKeyId } = notifications.paramsEncryption;
    const keys = new Map<string, Buffer>();

    this.currentKey = key ? { id: keyId, material: AesGcmEmailTemplateParamsCipher.loadKey(key, keyId) } : null;

    if (previousKey && previousKeyId) {
      keys.set(previousKeyId, AesGcmEmailTemplateParamsCipher.loadKey(previousKey, previousKeyId));
    }

    if (this.currentKey) {
      keys.set(this.currentKey.id, this.currentKey.material);
    }

    this.keysById = keys;
  }

  encrypt(plaintext: string, aad: string): string {
    if (!this.currentKey) {
      throw new Error('Email template params encryption key is not configured.');
    }

    const iv = randomBytes(EmailTemplateParamsEnvelope.IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.currentKey.material, iv, {
      authTagLength: EmailTemplateParamsEnvelope.TAG_BYTES,
    });
    cipher.setAAD(Buffer.from(aad, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);

    return [
      EmailTemplateParamsEnvelope.PREFIX + this.currentKey.id,
      iv.toString(ENCODING),
      cipher.getAuthTag().toString(ENCODING),
      ciphertext.toString(ENCODING),
    ].join(EmailTemplateParamsEnvelope.SEPARATOR);
  }

  decrypt(envelope: string, aad: string): string {
    try {
      return this.decryptOrThrow(envelope, aad);
    } catch {
      // Deliberately drops the original error: it must never carry envelope or key material.
      throw new EmailTemplateParamsDecryptionError();
    }
  }

  isEnvelope(value: unknown): value is string {
    return typeof value === 'string' && value.startsWith(EmailTemplateParamsEnvelope.PREFIX);
  }

  private decryptOrThrow(envelope: string, aad: string): string {
    if (!this.isEnvelope(envelope)) {
      throw new Error('Not an envelope.');
    }

    const parts = envelope
      .slice(EmailTemplateParamsEnvelope.PREFIX.length)
      .split(EmailTemplateParamsEnvelope.SEPARATOR);

    if (parts.length !== ENVELOPE_FIELDS_AFTER_PREFIX) {
      throw new Error('Malformed envelope.');
    }

    const [keyId, ivPart, tagPart, ciphertextPart] = parts;
    const key = this.keysById.get(keyId);
    const iv = Buffer.from(ivPart, ENCODING);
    const tag = Buffer.from(tagPart, ENCODING);

    if (
      !key ||
      iv.length !== EmailTemplateParamsEnvelope.IV_BYTES ||
      tag.length !== EmailTemplateParamsEnvelope.TAG_BYTES
    ) {
      throw new Error('Unusable envelope.');
    }

    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: EmailTemplateParamsEnvelope.TAG_BYTES });
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(tag);

    return Buffer.concat([decipher.update(Buffer.from(ciphertextPart, ENCODING)), decipher.final()]).toString('utf8');
  }

  private static loadKey(value: string, keyId: string): Buffer {
    const material = decodeEmailTemplateParamsEncryptionKey(value);

    if (!material) {
      throw new Error(`Email template params encryption key "${keyId}" must be a base64-encoded 32-byte key.`);
    }

    return material;
  }
}
