import { ProcessRoles } from '@/common/models/constants/process-role.constants';
import { getAuthSecretsConfigInvariantError } from '@/config/auth-secrets-env.schema';
import { bullmqRedisPasswordSchema } from '@/config/bullmq-env.schema';
import dependencyMonitorConfig from '@/config/dependency-monitor.config';
import fiscalNotesConfig, { fiscalNotesEnvSchema } from '@/config/fiscal-notes.config';
import healthConfig, { healthEnvSchema } from '@/config/health.config';
import mailConfig from '@/config/mail.config';
import notificationsConfig, {
  decodeEmailTemplateParamsEncryptionKey,
  EmailTemplateParamsEncryptionEnv,
} from '@/config/notifications.config';
import { EmailTemplateParamsEnvelope } from '@/modules/notifications/domain/constants/email-message.constants';
import objectStorageConfig from '@/config/object-storage.config';
import observabilityConfig from '@/config/observability.config';
import queueConfig from '@/config/queue.config';
import workerConfig from '@/config/worker.config';
import { throttleEnvSchema } from '@/config/throttle-env.schema';
import { workerResilienceEnvSchema } from '@/config/worker-resilience-env.schema';
import { PinoLogLevels, VALID_LOG_LEVELS } from '@/shared/observability/constants/observability.constants';
import {
  EMAIL_VERIFICATION_MAX_COOLDOWN_SECONDS,
  EMAIL_VERIFICATION_MINIMUM_USABLE_TOKEN_SECONDS,
} from '@/modules/auth/domain/constants/email-verification.constants';
import { Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import Joi from 'joi';
import { join } from 'path';
import appConfig from './app.config';
import databaseConfig, {
  POSTGRES_QUERY_TIMEOUT_MARGIN_MS,
  POSTGRES_STATEMENT_TIMEOUT_MS_BY_ROLE,
} from './database.config';
import googleOauthConfig from './google-oauth.config';
import jwtConfig from './jwt.config';
import { postgresEnvSchema } from './postgres-env.schema';
import redisConfig from './redis.config';
import throttleConfig from './throttle.config';

export const getWorkerConfigInvariantError = (value: Record<string, unknown>): string | null => {
  if (Number(value.OUTBOX_LEASE_RENEW_INTERVAL_MS) >= Number(value.OUTBOX_LEASE_MS)) {
    return 'OUTBOX_LEASE_RENEW_INTERVAL_MS must be lower than OUTBOX_LEASE_MS';
  }

  if (Number(value.OUTBOX_CONCURRENCY) > Number(value.OUTBOX_BATCH_SIZE)) {
    return 'OUTBOX_CONCURRENCY must not exceed OUTBOX_BATCH_SIZE';
  }

  if (Number(value.WORKER_HEARTBEAT_INTERVAL_MS) >= Number(value.WORKER_HEARTBEAT_TTL_MS)) {
    return 'WORKER_HEARTBEAT_INTERVAL_MS must be lower than WORKER_HEARTBEAT_TTL_MS';
  }

  return null;
};

/**
 * O cliente só deve desistir (`query_timeout`) depois que o servidor cancelaria a consulta
 * (`statement_timeout`); caso contrário o `57014` nunca chega e o erro vira indisponibilidade.
 * Considera os padrões por PROCESS_ROLE quando só um dos dois é informado.
 */
export const getPostgresTimeoutInvariantError = (value: Record<string, unknown>): string | null => {
  const role = value.PROCESS_ROLE === ProcessRoles.WORKER ? ProcessRoles.WORKER : ProcessRoles.API;
  const statementTimeoutMs =
    value.POSTGRES_STATEMENT_TIMEOUT_MS === undefined
      ? POSTGRES_STATEMENT_TIMEOUT_MS_BY_ROLE[role]
      : Number(value.POSTGRES_STATEMENT_TIMEOUT_MS);
  const queryTimeoutMs =
    value.POSTGRES_QUERY_TIMEOUT_MS === undefined
      ? statementTimeoutMs + POSTGRES_QUERY_TIMEOUT_MARGIN_MS
      : Number(value.POSTGRES_QUERY_TIMEOUT_MS);

  if (queryTimeoutMs <= statementTimeoutMs) {
    return `POSTGRES_QUERY_TIMEOUT_MS (${queryTimeoutMs}) must be greater than POSTGRES_STATEMENT_TIMEOUT_MS (${statementTimeoutMs})`;
  }

  return null;
};

export const getEmailVerificationConfigInvariantError = (value: Record<string, unknown>): string | null => {
  const tokenTtlSeconds = Number(value.EMAIL_VERIFICATION_TOKEN_TTL_MINUTES) * 60;
  const minimumTokenTtlSeconds =
    EMAIL_VERIFICATION_MAX_COOLDOWN_SECONDS + EMAIL_VERIFICATION_MINIMUM_USABLE_TOKEN_SECONDS;

  if (tokenTtlSeconds < minimumTokenTtlSeconds) {
    return `EMAIL_VERIFICATION_TOKEN_TTL_MINUTES must preserve at least ${minimumTokenTtlSeconds} seconds for cooldown and useful delivery`;
  }

  return null;
};

const isPresent = (value: unknown): boolean => typeof value === 'string' && value.length > 0;

export const getEmailTemplateParamsEncryptionConfigInvariantError = (value: Record<string, unknown>): string | null => {
  const env = EmailTemplateParamsEncryptionEnv;
  const hasPreviousKey = isPresent(value[env.PREVIOUS_KEY]);
  const hasPreviousKeyId = isPresent(value[env.PREVIOUS_KEY_ID]);
  const keyId = isPresent(value[env.KEY_ID]) ? String(value[env.KEY_ID]) : EmailTemplateParamsEnvelope.DEFAULT_KEY_ID;

  // Error messages never echo key material.
  if (!isPresent(value[env.KEY])) {
    return `${env.KEY} is required`;
  }

  if (decodeEmailTemplateParamsEncryptionKey(String(value[env.KEY])) === null) {
    return `${env.KEY} must be a base64-encoded 32-byte key`;
  }

  if (!EmailTemplateParamsEnvelope.KEY_ID_PATTERN.test(keyId)) {
    return `${env.KEY_ID} must match ${EmailTemplateParamsEnvelope.KEY_ID_PATTERN.source}`;
  }

  if (hasPreviousKey !== hasPreviousKeyId) {
    return `${env.PREVIOUS_KEY} and ${env.PREVIOUS_KEY_ID} must be configured together`;
  }

  if (hasPreviousKey) {
    if (decodeEmailTemplateParamsEncryptionKey(String(value[env.PREVIOUS_KEY])) === null) {
      return `${env.PREVIOUS_KEY} must be a base64-encoded 32-byte key`;
    }

    const previousKeyId = String(value[env.PREVIOUS_KEY_ID]);

    if (!EmailTemplateParamsEnvelope.KEY_ID_PATTERN.test(previousKeyId)) {
      return `${env.PREVIOUS_KEY_ID} must match ${EmailTemplateParamsEnvelope.KEY_ID_PATTERN.source}`;
    }

    if (previousKeyId === keyId) {
      return `${env.PREVIOUS_KEY_ID} must differ from ${env.KEY_ID}`;
    }
  }

  return null;
};

export const swaggerEnabledEnvSchema = Joi.boolean().truthy('true').falsy('false').optional();

@Module({
  imports: [
    NestConfigModule.forRoot({
      cache: true,
      load: [
        databaseConfig,
        jwtConfig,
        googleOauthConfig,
        redisConfig,
        throttleConfig,
        appConfig,
        objectStorageConfig,
        mailConfig,
        notificationsConfig,
        queueConfig,
        workerConfig,
        dependencyMonitorConfig,
        observabilityConfig,
        fiscalNotesConfig,
        healthConfig,
      ],
      envFilePath: join(process.cwd(), '..', '.env'),
      isGlobal: true,
      validationSchema: Joi.object({
        PROCESS_ROLE: Joi.string().valid(ProcessRoles.API, ProcessRoles.WORKER).default(ProcessRoles.API),
        ...postgresEnvSchema,
        ...workerResilienceEnvSchema,
        ...throttleEnvSchema,
        ...healthEnvSchema,
        ...fiscalNotesEnvSchema,

        JWT_ACCESS_SECRET: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.API,
          then: Joi.string().min(32).required(),
          otherwise: Joi.string().optional(),
        }),
        JWT_REFRESH_SECRET: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.API,
          then: Joi.string().min(32).required(),
          otherwise: Joi.string().optional(),
        }),
        JWT_ACCESS_EXPIRES_IN: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.API,
          then: Joi.string().required(),
          otherwise: Joi.string().optional(),
        }),
        JWT_REFRESH_EXPIRES_IN: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.API,
          then: Joi.string().required(),
          otherwise: Joi.string().optional(),
        }),

        // google oauth
        GOOGLE_CLIENT_ID: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.API,
          then: Joi.string().required(),
          otherwise: Joi.string().optional(),
        }),
        GOOGLE_CLIENT_SECRET: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.API,
          then: Joi.string().required(),
          otherwise: Joi.string().optional(),
        }),
        GOOGLE_CALLBACK_URL: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.API,
          then: Joi.string().uri().required(),
          otherwise: Joi.string().uri().optional(),
        }),
        GOOGLE_LINK_CALLBACK_URI: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.API,
          then: Joi.string().uri().required(),
          otherwise: Joi.string().uri().optional(),
        }),

        // redis
        REDIS_HOST: Joi.string().required(),
        REDIS_PORT: Joi.number().required(),
        REDIS_PASSWORD: Joi.string().required(),
        REDIS_TTL: Joi.number().default(3600),
        PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.API,
          then: Joi.when('NODE_ENV', {
            is: 'test',
            then: Joi.string().min(32).default('test-password-change-hmac-secret-32-characters'),
            otherwise: Joi.string().min(32).required(),
          }),
          otherwise: Joi.string().optional(),
        }),

        // mail
        MAIL_ENABLED: Joi.boolean().truthy('true').falsy('false').default(false),
        MAIL_PROVIDER: Joi.string().valid('brevo', 'noop').default('noop'),
        MAIL_DEFAULT_FROM_EMAIL: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.WORKER,
          then: Joi.when('MAIL_ENABLED', {
            is: true,
            then: Joi.string().email().required(),
            otherwise: Joi.string().email().optional(),
          }),
          otherwise: Joi.string().email().optional(),
        }),
        MAIL_DEFAULT_FROM_NAME: Joi.string().trim().optional(),
        BREVO_API_KEY: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.WORKER,
          then: Joi.when('MAIL_ENABLED', {
            is: true,
            then: Joi.when('MAIL_PROVIDER', {
              is: 'brevo',
              then: Joi.string().required().invalid(''),
              otherwise: Joi.string().allow('').optional(),
            }),
            otherwise: Joi.string().allow('').optional(),
          }),
          otherwise: Joi.string().allow('').optional(),
        }),
        BREVO_API_BASE_URL: Joi.string().uri().default('https://api.brevo.com/v3'),
        BREVO_API_TIMEOUT_MS: Joi.number().integer().min(1).default(10000),
        BREVO_API_MAX_RETRIES: Joi.number().integer().min(0).default(2),
        BREVO_TEMPLATE_WELCOME_EMAIL_V1_ID: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.WORKER,
          then: Joi.when('MAIL_ENABLED', {
            is: true,
            then: Joi.when('MAIL_PROVIDER', {
              is: 'brevo',
              then: Joi.number().integer().positive().required(),
              otherwise: Joi.number().integer().positive().optional(),
            }),
            otherwise: Joi.number().integer().positive().optional(),
          }),
          otherwise: Joi.number().integer().positive().optional(),
        }),
        BREVO_TEMPLATE_EMAIL_VERIFICATION_V1_ID: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.WORKER,
          then: Joi.when('MAIL_ENABLED', {
            is: true,
            then: Joi.when('MAIL_PROVIDER', {
              is: 'brevo',
              then: Joi.number().integer().positive().required(),
              otherwise: Joi.number().integer().positive().optional(),
            }),
            otherwise: Joi.number().integer().positive().optional(),
          }),
          otherwise: Joi.number().integer().positive().optional(),
        }),
        BREVO_TEMPLATE_PASSWORD_CHANGED_V1_ID: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.WORKER,
          then: Joi.when('MAIL_ENABLED', {
            is: true,
            then: Joi.when('MAIL_PROVIDER', {
              is: 'brevo',
              then: Joi.number().integer().positive().required(),
              otherwise: Joi.number().integer().positive().optional(),
            }),
            otherwise: Joi.number().integer().positive().optional(),
          }),
          otherwise: Joi.number().integer().positive().optional(),
        }),
        BREVO_TEMPLATE_PASSWORD_CHANGE_BLOCKED_V1_ID: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.WORKER,
          then: Joi.when('MAIL_ENABLED', {
            is: true,
            then: Joi.when('MAIL_PROVIDER', {
              is: 'brevo',
              then: Joi.number().integer().positive().required(),
              otherwise: Joi.number().integer().positive().optional(),
            }),
            otherwise: Joi.number().integer().positive().optional(),
          }),
          otherwise: Joi.number().integer().positive().optional(),
        }),

        // notifications
        NOTIFICATIONS_DASHBOARD_PATH: Joi.string().trim().pattern(/^\//).default('/dashboard'),
        NOTIFICATIONS_EMAIL_PREFERENCES_PATH: Joi.string().trim().pattern(/^\//).default('/settings/email-preferences'),
        NOTIFICATIONS_EMAIL_VERIFICATION_PATH: Joi.string().trim().pattern(/^\//).default('/verification-email'),
        EMAIL_VERIFICATION_TOKEN_TTL_MINUTES: Joi.number().integer().min(1).default(15),
        SUPPORT_URL: Joi.when('MAIL_ENABLED', {
          is: true,
          then: Joi.string().uri().required(),
          otherwise: Joi.string().uri().default('http://localhost:5173/support'),
        }),
        SUPPORT_URL_LABEL: Joi.string().trim().min(1).default('Central de ajuda'),
        // Key material is validated by getEmailTemplateParamsEncryptionConfigInvariantError so errors never echo it.
        [EmailTemplateParamsEncryptionEnv.KEY]: Joi.string().empty('').required(),
        [EmailTemplateParamsEncryptionEnv.KEY_ID]: Joi.string()
          .empty('')
          .default(EmailTemplateParamsEnvelope.DEFAULT_KEY_ID),
        [EmailTemplateParamsEncryptionEnv.PREVIOUS_KEY]: Joi.string().empty('').optional(),
        [EmailTemplateParamsEncryptionEnv.PREVIOUS_KEY_ID]: Joi.string().empty('').optional(),

        // bullmq
        BULLMQ_REDIS_HOST: Joi.string().required(),
        BULLMQ_REDIS_PORT: Joi.number().port().default(6379),
        BULLMQ_REDIS_PASSWORD: bullmqRedisPasswordSchema,
        BULLMQ_REDIS_DB: Joi.number().integer().min(0).default(1),
        BULLMQ_PREFIX: Joi.string().trim().min(1).default('personal-finance'),
        BULLMQ_DEFAULT_ATTEMPTS: Joi.number().integer().min(1).default(5),
        BULLMQ_BACKOFF_TYPE: Joi.string().valid('fixed', 'exponential').default('exponential'),
        BULLMQ_BACKOFF_DELAY_MS: Joi.number().integer().min(1).default(5000),
        BULLMQ_REMOVE_ON_COMPLETE: Joi.number().integer().min(0).default(1000),
        BULLMQ_REMOVE_ON_FAIL: Joi.number().integer().min(0).default(5000),
        BULLMQ_DEFAULT_CONCURRENCY: Joi.number().integer().min(1).default(5),

        OUTBOX_POLL_INTERVAL_MS: Joi.number().integer().min(100).default(1000),
        OUTBOX_BATCH_SIZE: Joi.number().integer().min(1).default(25),
        OUTBOX_CONCURRENCY: Joi.number().integer().min(1).default(5),
        OUTBOX_LEASE_MS: Joi.number().integer().min(1000).default(30000),
        OUTBOX_LEASE_RENEW_INTERVAL_MS: Joi.number().integer().min(100).default(10000),
        WORKER_SHUTDOWN_TIMEOUT_MS: Joi.number().integer().min(1000).default(30000),
        EMAIL_ENQUEUE_RECONCILE_INTERVAL_MS: Joi.number().integer().min(1000).default(30000),
        EMAIL_ENQUEUE_RECONCILE_BATCH_SIZE: Joi.number().integer().min(1).default(100),
        EMAIL_ENQUEUE_STALE_AFTER_MS: Joi.number().integer().min(0).default(30000),
        ASSET_RECONCILER_INTERVAL_MS: Joi.number().integer().min(1000).default(60000),
        ASSET_RECONCILER_BATCH_SIZE: Joi.number().integer().min(1).default(50),
        ASSET_RECONCILER_DELETE_GRACE_PERIOD_MS: Joi.number().integer().min(0).default(30000),
        ASSET_RECONCILER_STALE_PENDING_MS: Joi.number().integer().min(1000).default(7200000),
        WORKER_HEARTBEAT_INTERVAL_MS: Joi.number().integer().min(1000).default(10000),
        WORKER_HEARTBEAT_TTL_MS: Joi.number().integer().min(2000).default(30000),

        // storage r2
        R2_ENDPOINT: Joi.string().required(),
        R2_ACCOUNT_ID: Joi.string().required(),
        R2_ACCESS_KEY_ID: Joi.string().required(),
        R2_SECRET_ACCESS_KEY: Joi.string().required(),
        R2_PUBLIC_BUCKET_NAME: Joi.string().required(),
        R2_PRIVATE_BUCKET_NAME: Joi.string().required(),
        R2_PUBLIC_BASE_URL: Joi.string().uri().required(),

        // app
        CSRF_ALLOWED_ORIGINS: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.API,
          then: Joi.string()
            .trim()
            .min(1)
            .required()
            .custom((value: string, helpers) => {
              const origins = value
                .split(',')
                .map(origin => origin.trim())
                .filter(Boolean);

              if (origins.length === 0) {
                return helpers.error('any.invalid');
              }

              for (const origin of origins) {
                try {
                  const parsed = new URL(origin);

                  if (parsed.origin !== origin) {
                    return helpers.error('string.uri');
                  }
                } catch {
                  return helpers.error('string.uri');
                }
              }

              return value;
            }, 'CSRF allowed origins validation')
            .messages({
              'any.invalid': 'CSRF_ALLOWED_ORIGINS must contain at least one valid origin',
              'string.uri': 'CSRF_ALLOWED_ORIGINS must be a comma-separated list of valid origins',
            }),
          otherwise: Joi.string().optional(),
        }),
        FRONTEND_URL: Joi.string().uri().required(),
        NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
        LOG_LEVEL: Joi.when('NODE_ENV', {
          is: 'test',
          then: Joi.string()
            .valid(...VALID_LOG_LEVELS)
            .default(PinoLogLevels.SILENT),
          otherwise: Joi.string()
            .valid(...VALID_LOG_LEVELS)
            .default(PinoLogLevels.INFO),
        }),
        TELEGRAM_ALERTS_ENABLED: Joi.boolean().truthy('true').falsy('false').default(false),
        TELEGRAM_BOT_TOKEN: Joi.string().trim().allow('').optional(),
        TELEGRAM_ALERT_CHAT_ID: Joi.string().trim().allow('').optional(),
        TELEGRAM_API_BASE_URL: Joi.string().uri().default('https://api.telegram.org'),
        TELEGRAM_ALERT_TIMEOUT_MS: Joi.number().integer().min(1000).max(10000).default(4000),
        ALERT_COOLDOWN_CRITICAL_SECONDS: Joi.number().integer().min(60).max(86400).default(900),
        ALERT_COOLDOWN_WARN_SECONDS: Joi.number().integer().min(60).max(86400).default(1800),
        PORT: Joi.number().default(3000),
        SWAGGER_ENABLED: swaggerEnabledEnvSchema,
        APP_URL: Joi.when('PROCESS_ROLE', {
          is: ProcessRoles.API,
          then: Joi.string().uri().required(),
          otherwise: Joi.string().uri().optional(),
        }),
      }).custom((value: Record<string, unknown>, helpers) => {
        const authSecretsInvariantError = getAuthSecretsConfigInvariantError(value);
        if (authSecretsInvariantError) {
          return helpers.message({ custom: authSecretsInvariantError });
        }

        const emailVerificationInvariantError = getEmailVerificationConfigInvariantError(value);
        if (emailVerificationInvariantError) {
          return helpers.message({ custom: emailVerificationInvariantError });
        }

        const paramsEncryptionInvariantError = getEmailTemplateParamsEncryptionConfigInvariantError(value);
        if (paramsEncryptionInvariantError) {
          return helpers.message({ custom: paramsEncryptionInvariantError });
        }

        const postgresTimeoutInvariantError = getPostgresTimeoutInvariantError(value);
        if (postgresTimeoutInvariantError) {
          return helpers.message({ custom: postgresTimeoutInvariantError });
        }

        const invariantError = getWorkerConfigInvariantError(value);
        if (invariantError) {
          return helpers.message({ custom: invariantError });
        }

        return value;
      }),
      validationOptions: {
        abortEarly: true,
        allowUnknown: true,
      },
    }),
  ],
})
export class ConfigModule {}
