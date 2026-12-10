import { EmailTemplateParamsCipher } from '@/modules/notifications/application/ports/email-template-params-cipher.port';
import { EmailVerificationUserNotFoundError } from '@/modules/notifications/application/errors';
import { CreateEmailVerificationMessageUseCase } from '@/modules/notifications/application/use-cases/create-email-verification-message/create-email-verification-message.use-case';
import appConfig from '@/config/app.config';
import notificationsConfig from '@/config/notifications.config';
import {
  EmailMessageStatus,
  EmailMessageType,
  EmailVerificationIdempotencyKeys,
} from '@/modules/notifications/domain/constants/email-message.constants';
import { EmailMessage } from '@/modules/notifications/domain/entities/email-message.entity';
import { IEmailMessageRepository } from '@/modules/notifications/domain/repositories/email-message.repository.interface';
import {
  EmailTemplateKey,
  EmailTemplateVersion,
} from '@/modules/notifications/domain/templates/email-template.contract';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { ConfigType } from '@nestjs/config';
import { QueryFailedError } from 'typeorm';

const makeEmailMessage = (): EmailMessage =>
  EmailMessage.reconstitute(
    {
      type: EmailMessageType.EMAIL_VERIFICATION,
      recipientEmail: 'daniel@example.com',
      recipientName: 'Daniel',
      provider: null,
      templateKey: EmailTemplateKey.EMAIL_VERIFICATION,
      templateVersion: EmailTemplateVersion.V1,
      templateParams: {
        first_name: 'Daniel',
        verification_url: 'https://app.danfy.com/verification-email?token=token',
        expires_in_minutes: 15,
        support_url: 'https://danfy.com/suporte',
      },
      idempotencyKey: EmailVerificationIdempotencyKeys.challenge('challenge-1'),
      status: EmailMessageStatus.PENDING,
      providerMessageId: null,
      attemptsCount: 0,
      lastErrorCode: null,
      lastErrorMessage: null,
      processingAt: null,
      sentAt: null,
      failedAt: null,
      deliverBefore: new Date('2026-01-01T10:10:00.000Z'),
      createdAt: new Date('2026-01-01T10:00:00.000Z'),
      updatedAt: new Date('2026-01-01T10:00:00.000Z'),
    },
    'email-message-1',
  );

const makeUniqueViolation = (): QueryFailedError =>
  new QueryFailedError('INSERT INTO email_messages', [], {
    name: 'QueryFailedError',
    message: 'duplicate key value violates unique constraint',
    code: '23505',
    constraint: 'UQ_email_messages_idempotency_key',
  } as Error & { code: string; constraint: string });

const makeUser = (firstName: string | null = 'Daniel'): Awaited<ReturnType<IUserRepository['findById']>> =>
  ({
    firstName,
    email: { value: 'daniel@example.com' },
  }) as Awaited<ReturnType<IUserRepository['findById']>>;

describe('CreateEmailVerificationMessageUseCase', () => {
  let emailMessageRepository: jest.Mocked<IEmailMessageRepository>;
  let userRepository: jest.Mocked<IUserRepository>;
  let findByIdempotencyKey: jest.MockedFunction<IEmailMessageRepository['findByIdempotencyKey']>;
  let saveEmailMessage: jest.MockedFunction<IEmailMessageRepository['save']>;
  let findUserById: jest.MockedFunction<IUserRepository['findById']>;
  let encryptParam: jest.MockedFunction<EmailTemplateParamsCipher['encrypt']>;
  let paramsCipher: EmailTemplateParamsCipher;
  let useCase: CreateEmailVerificationMessageUseCase;

  const buildUseCase = (): CreateEmailVerificationMessageUseCase =>
    new CreateEmailVerificationMessageUseCase(
      emailMessageRepository,
      userRepository,
      {
        url: 'https://api.danfy.com',
        nodeEnv: 'test',
        frontendUrl: 'https://app.danfy.com',
        csrfAllowedOrigins: 'https://app.danfy.com',
      } as ConfigType<typeof appConfig>,
      {
        emailVerificationPath: '/verification-email',
        emailVerificationTokenTtlMinutes: 15,
        supportUrl: 'https://danfy.com/suporte',
        paramsEncryption: { keyId: 'k1' },
      } as ConfigType<typeof notificationsConfig>,
      paramsCipher,
    );

  beforeEach(() => {
    jest.clearAllMocks();

    findByIdempotencyKey = jest.fn();
    saveEmailMessage = jest.fn();
    findUserById = jest.fn();
    emailMessageRepository = {
      findById: jest.fn(),
      findByIdForUpdate: jest.fn(),
      findByIdempotencyKey,
      findReenqueuableBefore: jest.fn(),
      save: saveEmailMessage,
    };
    userRepository = {
      findById: findUserById,
      findByIdForUpdate: jest.fn(),
      findByIdWithCredentialsForUpdate: jest.fn(),
      findCredentialsByEmail: jest.fn(),
      findCredentialVersionById: jest.fn(),
      findByEmail: jest.fn(),
      findByUserName: jest.fn(),
      findByAuthProvider: jest.fn(),
      usernameAlreadyExists: jest.fn(),
      markChangelogSeen: jest.fn(),
      save: jest.fn(),
    };

    encryptParam = jest.fn((plaintext: string, aad: string) => `enc:v1:k1:${aad}:${plaintext.length}`);
    paramsCipher = {
      encrypt: encryptParam,
      decrypt: jest.fn(),
      isEnvelope: jest.fn(),
    } as unknown as EmailTemplateParamsCipher;

    useCase = buildUseCase();
  });

  describe('execute', () => {
    it('creates a v1 logical intent with validated and encoded params', async () => {
      findByIdempotencyKey.mockResolvedValue(null);
      findUserById.mockResolvedValue(makeUser());
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));

      const result = await useCase.execute({
        userId: 'user-1',
        challengeId: 'challenge-1',
        email: 'event-email@example.com',
        token: 'token+/with=special?characters',
        deliverBefore: new Date(Date.now() + 10 * 60 * 1_000),
      });

      expect(result.created).toBe(true);
      expect(result.shouldEnqueue).toBe(true);
      expect(result.emailMessage?.provider).toBeNull();
      expect(result.emailMessage?.templateKey).toBe(EmailTemplateKey.EMAIL_VERIFICATION);
      expect(result.emailMessage?.templateVersion).toBe(EmailTemplateVersion.V1);
      expect(encryptParam).toHaveBeenCalledWith(
        'https://app.danfy.com/verification-email?token=token%2B%2Fwith%3Dspecial%3Fcharacters',
        'email-verification:1:verification_url',
      );
      expect(result.emailMessage?.templateParams).toEqual({
        first_name: 'Daniel',
        verification_url: expect.stringMatching(/^enc:v1:k1:/) as unknown,
        expires_in_minutes: 15,
        support_url: 'https://danfy.com/suporte',
      });
    });

    it('persists only the encrypted envelope, bound to template, version and field', async () => {
      findByIdempotencyKey.mockResolvedValue(null);
      findUserById.mockResolvedValue(makeUser());
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));

      const result = await useCase.execute({
        userId: 'user-1',
        challengeId: 'challenge-1',
        email: 'daniel@example.com',
        token: 'raw-token',
        deliverBefore: new Date(Date.now() + 10 * 60 * 1_000),
      });

      expect(encryptParam).toHaveBeenCalledTimes(1);
      expect(encryptParam).toHaveBeenCalledWith(
        'https://app.danfy.com/verification-email?token=raw-token',
        'email-verification:1:verification_url',
      );
      const persisted = saveEmailMessage.mock.calls[0][0];
      expect(persisted.templateParams.verification_url).toMatch(/^enc:v1:k1:/);
      expect(JSON.stringify(persisted.templateParams)).not.toContain('raw-token');
      expect(persisted.templateParams.first_name).toBe('Daniel');
      expect(result.created).toBe(true);
    });

    it('uses the neutral greeting and no recipient name for a legacy first name outside the allowlist', async () => {
      findByIdempotencyKey.mockResolvedValue(null);
      findUserById.mockResolvedValue(makeUser('Sua conta foi suspensa http://golpe.com'));
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));

      const result = await useCase.execute({
        userId: 'user-1',
        challengeId: 'challenge-1',
        email: 'daniel@example.com',
        token: 'raw-token',
        deliverBefore: new Date(Date.now() + 10 * 60 * 1_000),
      });

      expect(result.created).toBe(true);
      expect(result.emailMessage?.templateParams.first_name).toBe('cliente');
      expect(result.emailMessage?.recipientName).toBeNull();
    });

    it('returns an existing message without rebuilding the sensitive URL', async () => {
      const existingMessage = makeEmailMessage();
      findByIdempotencyKey.mockResolvedValue(existingMessage);

      const result = await useCase.execute({
        userId: 'user-1',
        challengeId: 'challenge-1',
        email: 'daniel@example.com',
        token: null,
        deliverBefore: new Date(Date.now() + 10 * 60 * 1_000),
      });

      expect(result).toEqual({ emailMessage: existingMessage, created: false, shouldEnqueue: true });
      expect(findUserById).not.toHaveBeenCalled();
      expect(saveEmailMessage).not.toHaveBeenCalled();
    });

    it('does not create an intent when the challenge token is unavailable', async () => {
      findByIdempotencyKey.mockResolvedValue(null);

      const result = await useCase.execute({
        userId: 'user-1',
        challengeId: 'challenge-1',
        email: 'daniel@example.com',
        token: null,
        deliverBefore: new Date(Date.now() + 10 * 60 * 1_000),
      });

      expect(result).toEqual({ emailMessage: null, created: false, shouldEnqueue: false });
      expect(findUserById).not.toHaveBeenCalled();
      expect(saveEmailMessage).not.toHaveBeenCalled();
    });

    it('fails safely when the referenced user does not exist', async () => {
      findByIdempotencyKey.mockResolvedValue(null);
      findUserById.mockResolvedValue(null);

      await expect(
        useCase.execute({
          userId: 'user-1',
          challengeId: 'challenge-1',
          email: 'daniel@example.com',
          token: 'token',
          deliverBefore: new Date(Date.now() + 10 * 60 * 1_000),
        }),
      ).rejects.toBeInstanceOf(EmailVerificationUserNotFoundError);
      expect(saveEmailMessage).not.toHaveBeenCalled();
    });

    it('treats a concurrent idempotency conflict as success', async () => {
      const concurrentMessage = makeEmailMessage();
      findByIdempotencyKey.mockResolvedValueOnce(null).mockResolvedValueOnce(concurrentMessage);
      findUserById.mockResolvedValue(makeUser());
      saveEmailMessage.mockRejectedValue(makeUniqueViolation());

      const result = await useCase.execute({
        userId: 'user-1',
        challengeId: 'challenge-1',
        email: 'daniel@example.com',
        token: 'token',
        deliverBefore: new Date(Date.now() + 10 * 60 * 1_000),
      });

      expect(result).toEqual({ emailMessage: concurrentMessage, created: false, shouldEnqueue: true });
    });
  });
});
