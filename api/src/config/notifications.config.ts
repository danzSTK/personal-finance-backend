import { EmailTemplateParamsEnvelope } from '@/modules/notifications/domain/constants/email-message.constants';
import { registerAs } from '@nestjs/config';

export const EmailTemplateParamsEncryptionEnv = {
  KEY: 'EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY',
  KEY_ID: 'EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY_ID',
  PREVIOUS_KEY: 'EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY',
  PREVIOUS_KEY_ID: 'EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY_ID',
  WRITE_ENABLED: 'EMAIL_TEMPLATE_PARAMS_ENCRYPTION_WRITE_ENABLED',
} as const;

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

/** Decodes a standard base64 AES-256 key; returns null unless it is exactly 32 bytes. */
export const decodeEmailTemplateParamsEncryptionKey = (value: string): Buffer | null => {
  if (value.length % 4 !== 0 || !BASE64_PATTERN.test(value)) {
    return null;
  }

  const decoded = Buffer.from(value, 'base64');

  return decoded.length === EmailTemplateParamsEnvelope.KEY_BYTES ? decoded : null;
};

export interface EmailTemplateParamsEncryptionConfig {
  writeEnabled: boolean;
  key?: string;
  keyId: string;
  previousKey?: string;
  previousKeyId?: string;
}

export interface NotificationsConfig {
  dashboardPath: string;
  emailPreferencesPath: string;
  emailVerificationPath: string;
  emailVerificationTokenTtlMinutes: number;
  supportUrl: string;
  supportUrlLabel: string;
  paramsEncryption: EmailTemplateParamsEncryptionConfig;
}

const readOptionalString = (key: string): string | undefined => {
  const value = process.env[key];

  return value && value.length > 0 ? value : undefined;
};

const normalizePath = (value: string): string => {
  const trimmed = value.trim();

  if (trimmed.startsWith('/')) {
    return trimmed;
  }

  return `/${trimmed}`;
};

export default registerAs(
  'notifications',
  (): NotificationsConfig => ({
    dashboardPath: normalizePath(process.env.NOTIFICATIONS_DASHBOARD_PATH ?? '/dashboard'),
    emailPreferencesPath: normalizePath(
      process.env.NOTIFICATIONS_EMAIL_PREFERENCES_PATH ?? '/settings/email-preferences',
    ),
    emailVerificationPath: normalizePath(process.env.NOTIFICATIONS_EMAIL_VERIFICATION_PATH ?? '/verification-email'),
    emailVerificationTokenTtlMinutes: Number(process.env.EMAIL_VERIFICATION_TOKEN_TTL_MINUTES ?? 15),
    supportUrl: process.env.SUPPORT_URL ?? `${process.env.FRONTEND_URL ?? 'http://localhost:5173'}/support`,
    supportUrlLabel: process.env.SUPPORT_URL_LABEL ?? 'Central de ajuda',
    paramsEncryption: {
      writeEnabled: process.env[EmailTemplateParamsEncryptionEnv.WRITE_ENABLED]?.toLowerCase() === 'true',
      key: readOptionalString(EmailTemplateParamsEncryptionEnv.KEY),
      keyId: readOptionalString(EmailTemplateParamsEncryptionEnv.KEY_ID) ?? EmailTemplateParamsEnvelope.DEFAULT_KEY_ID,
      previousKey: readOptionalString(EmailTemplateParamsEncryptionEnv.PREVIOUS_KEY),
      previousKeyId: readOptionalString(EmailTemplateParamsEncryptionEnv.PREVIOUS_KEY_ID),
    },
  }),
);
