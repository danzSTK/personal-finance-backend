import appConfig from '@/config/app.config';
import { ENTITIES } from '@/config/entities';
import notificationsConfig from '@/config/notifications.config';
import { ScrubTerminalEmailMessageVerificationUrl1789500000000 } from '@/database/migrations/1789500000000-ScrubTerminalEmailMessageVerificationUrl';
import { CreateEmailVerificationMessageUseCase } from '@/modules/notifications/application/use-cases/create-email-verification-message/create-email-verification-message.use-case';
import { SendEmailMessageUseCase } from '@/modules/notifications/application/use-cases/send-email-message/send-email-message.use-case';
import { EmailMessageStatus, EmailMessageType } from '@/modules/notifications/domain/constants/email-message.constants';
import { AesGcmEmailTemplateParamsCipher } from '@/modules/notifications/infrastructure/security/aes-gcm-email-template-params.cipher';
import { EmailMessageOrmEntity } from '@/modules/notifications/infrastructure/persistence/email-message-orm.entity';
import { EmailMessageRepository } from '@/modules/notifications/infrastructure/persistence/email-message.repository';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { MailService } from '@/shared/mail/mail.service';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { ConfigType } from '@nestjs/config';
import { randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

interface TemplateParamsRow {
  status: string;
  template_params: Record<string, unknown>;
  last_error_code: string | null;
}

const VERIFICATION_PATH = '/verification-email';
const ENCRYPTION_KEY = randomBytes(32).toString('base64');

describe('Email template params encryption (PostgreSQL)', () => {
  let postgres: StartedPostgreSqlContainer;
  let dataSource: DataSource;
  let repository: EmailMessageRepository;
  let sendMail: jest.MockedFunction<MailService['send']>;
  let sendUseCase: SendEmailMessageUseCase;

  const cipher = new AesGcmEmailTemplateParamsCipher({
    paramsEncryption: { writeEnabled: true, key: ENCRYPTION_KEY, keyId: 'k1' },
  } as ConfigType<typeof notificationsConfig>);

  const buildCreateUseCase = (writeEnabled: boolean): CreateEmailVerificationMessageUseCase =>
    new CreateEmailVerificationMessageUseCase(
      repository,
      {
        findById: () => Promise.resolve({ firstName: 'Daniel', email: { value: 'daniel@example.com' } }),
      } as unknown as IUserRepository,
      { frontendUrl: 'https://app.danfy.com' } as ConfigType<typeof appConfig>,
      {
        emailVerificationPath: VERIFICATION_PATH,
        emailVerificationTokenTtlMinutes: 15,
        supportUrl: 'https://danfy.com/suporte',
        paramsEncryption: { writeEnabled, keyId: 'k1' },
      } as ConfigType<typeof notificationsConfig>,
      cipher,
    );

  const loadRow = async (id: string): Promise<TemplateParamsRow> => {
    const rows = await dataSource.query<TemplateParamsRow[]>(
      `SELECT status, template_params, last_error_code FROM email_messages WHERE id = $1`,
      [id],
    );

    return rows[0];
  };

  const createMessage = async (token: string, writeEnabled = true): Promise<string> => {
    const result = await buildCreateUseCase(writeEnabled).execute({
      userId: randomUUID(),
      challengeId: randomUUID(),
      email: 'daniel@example.com',
      token,
      deliverBefore: new Date(Date.now() + 60 * 60 * 1_000),
    });

    if (!result.emailMessage) {
      throw new Error('Message was not created.');
    }

    return result.emailMessage.id;
  };

  const insertRow = async (status: string, templateParams: Record<string, unknown>): Promise<string> => {
    const id = randomUUID();
    await dataSource.query(
      `
        INSERT INTO email_messages (
          id, type, recipient_email, template_key, template_version, template_params, idempotency_key, status
        ) VALUES ($1, $2, 'daniel@example.com', 'email-verification', 1, $3::jsonb, $4, $5)
      `,
      [id, EmailMessageType.EMAIL_VERIFICATION, JSON.stringify(templateParams), `idem:${id}`, status],
    );

    return id;
  };

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('danfy_email_params_encryption')
      .withUsername('danfy')
      .withPassword('integration-postgres-password')
      .start();

    dataSource = new DataSource({
      type: 'postgres',
      url: postgres.getConnectionUri(),
      entities: ENTITIES,
      migrations: [join(process.cwd(), 'src/database/migrations/*{.ts,.js}')],
      synchronize: false,
      logging: false,
    });
    await dataSource.initialize();
    await dataSource.runMigrations();

    repository = new EmailMessageRepository(dataSource.getRepository(EmailMessageOrmEntity));
  });

  beforeEach(async () => {
    await dataSource.query('DELETE FROM email_messages');
    sendMail = jest.fn().mockResolvedValue({ provider: 'brevo', messageId: 'provider-1', accepted: 1 });
    sendUseCase = new SendEmailMessageUseCase(
      repository,
      { send: sendMail } as unknown as MailService,
      dataSource,
      cipher,
    );
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }
    await postgres?.stop();
  });

  describe('create with encrypted writes enabled', () => {
    it('persists no token in template_params while the message is pending', async () => {
      const id = await createMessage('raw-secret-token');

      const row = await loadRow(id);

      expect(row.status).toBe(EmailMessageStatus.PENDING);
      expect(JSON.stringify(row.template_params)).not.toContain('token=');
      expect(JSON.stringify(row.template_params)).not.toContain('raw-secret-token');
      expect(row.template_params.verification_url).toMatch(/^enc:v1:k1:/);
      expect(row.template_params.first_name).toBe('Daniel');
    });

    it('keeps the plaintext url when encrypted writes are disabled', async () => {
      const id = await createMessage('legacy-token', false);

      const row = await loadRow(id);

      expect(row.template_params.verification_url).toBe(`https://app.danfy.com${VERIFICATION_PATH}?token=legacy-token`);
    });
  });

  describe('send', () => {
    it('sends the decrypted link to the provider and clears verification_url after SENT', async () => {
      const id = await createMessage('raw-secret-token');

      const result = await sendUseCase.execute({ emailMessageId: id });

      expect(result).toEqual({ status: EmailMessageStatus.SENT, sent: true, unrecoverable: false });
      expect(sendMail).toHaveBeenCalledTimes(1);
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          params: expect.objectContaining({
            verification_url: `https://app.danfy.com${VERIFICATION_PATH}?token=raw-secret-token`,
          }) as unknown,
        }),
      );
      const row = await loadRow(id);
      expect(row.status).toBe(EmailMessageStatus.SENT);
      expect(row.template_params).not.toHaveProperty('verification_url');
      expect(row.template_params.first_name).toBe('Daniel');
    });

    it('sends a legacy plaintext row and clears verification_url after SENT', async () => {
      const id = await createMessage('legacy-token', false);

      await sendUseCase.execute({ emailMessageId: id });

      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          params: expect.objectContaining({
            verification_url: `https://app.danfy.com${VERIFICATION_PATH}?token=legacy-token`,
          }) as unknown,
        }),
      );
      expect((await loadRow(id)).template_params).not.toHaveProperty('verification_url');
    });

    it('fails permanently without calling the provider when the envelope was tampered with', async () => {
      const id = await createMessage('raw-secret-token');
      await dataSource.query(
        `UPDATE email_messages SET template_params = jsonb_set(template_params, '{verification_url}', to_jsonb(left(template_params->>'verification_url', -2) || 'AA')) WHERE id = $1`,
        [id],
      );

      const result = await sendUseCase.execute({ emailMessageId: id });

      expect(result).toEqual({ status: EmailMessageStatus.FAILED_PERMANENT, sent: false, unrecoverable: false });
      expect(sendMail).not.toHaveBeenCalled();
      const row = await loadRow(id);
      expect(row.last_error_code).toBe('EMAIL_TEMPLATE_PARAMS_DECRYPTION_FAILED');
      expect(row.template_params).not.toHaveProperty('verification_url');
    });

    it('fails permanently when the envelope was encrypted with an unknown key id', async () => {
      const id = await createMessage('raw-secret-token');
      await dataSource.query(
        `UPDATE email_messages SET template_params = jsonb_set(template_params, '{verification_url}', to_jsonb(replace(template_params->>'verification_url', 'enc:v1:k1:', 'enc:v1:k9:'))) WHERE id = $1`,
        [id],
      );

      await sendUseCase.execute({ emailMessageId: id });

      expect(sendMail).not.toHaveBeenCalled();
      expect((await loadRow(id)).last_error_code).toBe('EMAIL_TEMPLATE_PARAMS_DECRYPTION_FAILED');
    });

    it('clears verification_url when the delivery deadline cancels the message', async () => {
      const id = await createMessage('raw-secret-token');

      const result = await sendUseCase.execute({
        emailMessageId: id,
        now: new Date(Date.now() + 2 * 60 * 60 * 1_000),
      });

      expect(result.status).toBe(EmailMessageStatus.CANCELED);
      expect(sendMail).not.toHaveBeenCalled();
      const row = await loadRow(id);
      expect(row.status).toBe(EmailMessageStatus.CANCELED);
      expect(row.template_params).not.toHaveProperty('verification_url');
    });

    it('keeps the encrypted url while a retryable provider failure is pending retry', async () => {
      const id = await createMessage('raw-secret-token');
      sendMail.mockRejectedValue(new Error('provider down'));

      await expect(sendUseCase.execute({ emailMessageId: id })).rejects.toBeDefined();

      const row = await loadRow(id);
      expect(row.status).toBe(EmailMessageStatus.FAILED_RETRYABLE);
      expect(row.template_params.verification_url).toMatch(/^enc:v1:k1:/);
    });
  });

  describe('ScrubTerminalEmailMessageVerificationUrl1789500000000', () => {
    const migration = new ScrubTerminalEmailMessageVerificationUrl1789500000000();
    const leaked = {
      first_name: 'Daniel',
      verification_url: 'https://app.danfy.com/v?token=leak',
      expires_in_minutes: 15,
    };

    const runUp = async (): Promise<void> => {
      const queryRunner = dataSource.createQueryRunner();
      await queryRunner.connect();
      try {
        await migration.up(queryRunner);
      } finally {
        await queryRunner.release();
      }
    };

    it('removes verification_url from terminal rows and preserves non-terminal rows and other params', async () => {
      const terminalIds = await Promise.all(
        [EmailMessageStatus.SENT, EmailMessageStatus.FAILED_PERMANENT, EmailMessageStatus.CANCELED].map(status =>
          insertRow(status, leaked),
        ),
      );
      const activeIds = await Promise.all(
        [EmailMessageStatus.PENDING, EmailMessageStatus.PROCESSING, EmailMessageStatus.FAILED_RETRYABLE].map(status =>
          insertRow(status, leaked),
        ),
      );
      const terminalWithoutKeyId = await insertRow(EmailMessageStatus.SENT, { first_name: 'Daniel' });

      await runUp();

      for (const id of terminalIds) {
        expect((await loadRow(id)).template_params).toEqual({ first_name: 'Daniel', expires_in_minutes: 15 });
      }
      for (const id of activeIds) {
        expect((await loadRow(id)).template_params).toEqual(leaked);
      }
      expect((await loadRow(terminalWithoutKeyId)).template_params).toEqual({ first_name: 'Daniel' });
    });

    it('is idempotent and its down is a no-op', async () => {
      const id = await insertRow(EmailMessageStatus.SENT, leaked);

      await runUp();
      await runUp();
      await migration.down();

      expect((await loadRow(id)).template_params).toEqual({ first_name: 'Daniel', expires_in_minutes: 15 });
    });
  });
});
