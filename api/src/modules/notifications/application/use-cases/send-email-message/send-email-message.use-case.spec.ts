import { EmailTemplateParamsCipher } from '@/modules/notifications/application/ports/email-template-params-cipher.port';
import { EmailTemplateParamsDecryptionError } from '@/modules/notifications/application/errors';
import { MailError } from '@/shared/mail/errors/mail-error';
import { MailService } from '@/shared/mail/mail.service';
import { EmailMessageStatus, EmailMessageType } from '@/modules/notifications/domain/constants/email-message.constants';
import { EmailMessage } from '@/modules/notifications/domain/entities/email-message.entity';
import { IEmailMessageRepository } from '@/modules/notifications/domain/repositories/email-message.repository.interface';
import { SendEmailMessageUseCase } from '@/modules/notifications/application/use-cases/send-email-message/send-email-message.use-case';
import { DataSource, EntityManager } from 'typeorm';
import {
  EmailTemplateKey,
  EmailTemplateVersion,
} from '@/modules/notifications/domain/templates/email-template.contract';

const makeVerificationMessage = (verificationUrl: string): EmailMessage =>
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
        verification_url: verificationUrl,
        expires_in_minutes: 15,
        support_url: 'https://danfy.com/suporte',
      },
      idempotencyKey: 'email:verification:challenge:challenge-1',
      status: EmailMessageStatus.PENDING,
      providerMessageId: null,
      attemptsCount: 0,
      lastErrorCode: null,
      lastErrorMessage: null,
      processingAt: null,
      sentAt: null,
      failedAt: null,
      deliverBefore: null,
      createdAt: new Date('2026-01-01T10:00:00.000Z'),
      updatedAt: new Date('2026-01-01T10:00:00.000Z'),
    },
    'email-message-2',
  );

const makeEmailMessage = (deliverBefore: Date | null = null, firstName = 'Daniel'): EmailMessage =>
  EmailMessage.reconstitute(
    {
      type: EmailMessageType.WELCOME,
      recipientEmail: 'daniel@example.com',
      recipientName: 'Daniel',
      provider: null,
      templateKey: EmailTemplateKey.WELCOME,
      templateVersion: EmailTemplateVersion.V1,
      templateParams: {
        first_name: firstName,
        dashboard_url: 'https://app.danfy.com/dashboard',
        support_url: 'https://danfy.com/suporte',
        support_url_label: 'Central de ajuda',
        preferences_url: 'https://app.danfy.com/settings/email-preferences',
      },
      idempotencyKey: 'email:welcome:user:user-1',
      status: EmailMessageStatus.PENDING,
      providerMessageId: null,
      attemptsCount: 0,
      lastErrorCode: null,
      lastErrorMessage: null,
      processingAt: null,
      sentAt: null,
      failedAt: null,
      deliverBefore,
      createdAt: new Date('2026-01-01T10:00:00.000Z'),
      updatedAt: new Date('2026-01-01T10:00:00.000Z'),
    },
    'email-message-1',
  );

describe('SendEmailMessageUseCase', () => {
  let emailMessageRepository: jest.Mocked<IEmailMessageRepository>;
  let mailService: jest.Mocked<MailService>;
  let dataSource: DataSource;
  let manager: EntityManager;
  let findByIdForUpdate: jest.MockedFunction<IEmailMessageRepository['findByIdForUpdate']>;
  let saveEmailMessage: jest.MockedFunction<IEmailMessageRepository['save']>;
  let sendMail: jest.MockedFunction<MailService['send']>;
  let decryptParam: jest.MockedFunction<EmailTemplateParamsCipher['decrypt']>;
  let paramsCipher: EmailTemplateParamsCipher;
  let useCase: SendEmailMessageUseCase;

  beforeEach(() => {
    jest.clearAllMocks();

    manager = {} as EntityManager;
    findByIdForUpdate = jest.fn();
    saveEmailMessage = jest.fn();
    sendMail = jest.fn();
    const transaction = jest.fn(<T>(callback: (entityManager: EntityManager) => Promise<T>): Promise<T> => {
      return callback(manager);
    });
    emailMessageRepository = {
      findById: jest.fn(),
      findByIdForUpdate,
      findByIdempotencyKey: jest.fn(),
      findReenqueuableBefore: jest.fn(),
      save: saveEmailMessage,
    };
    mailService = {
      send: sendMail,
    } as unknown as jest.Mocked<MailService>;
    dataSource = {
      transaction,
    } as unknown as DataSource;
    decryptParam = jest.fn();
    paramsCipher = {
      encrypt: jest.fn(),
      decrypt: decryptParam,
      isEnvelope: jest.fn(
        (value: unknown): value is string => typeof value === 'string' && value.startsWith('enc:v1:'),
      ),
    } as unknown as EmailTemplateParamsCipher;
    useCase = new SendEmailMessageUseCase(emailMessageRepository, mailService, dataSource, paramsCipher);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('execute', () => {
    it('sends the email through MailService and marks the message as sent', async () => {
      const emailMessage = makeEmailMessage();
      findByIdForUpdate.mockResolvedValue(emailMessage);
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));
      sendMail.mockResolvedValue({ provider: 'brevo', messageId: 'brevo-message-1', accepted: 1 });

      const result = await useCase.execute({ emailMessageId: 'email-message-1' });

      expect(sendMail).toHaveBeenCalledWith({
        to: [{ email: 'daniel@example.com', name: 'Daniel' }],
        template: {
          key: 'welcome-email',
          version: 1,
        },
        params: emailMessage.templateParams,
        tags: ['welcome-email', 'WELCOME', 'v1'],
        metadata: {
          'X-Danfy-Email-Message-Id': 'email-message-1',
        },
      });
      expect(result).toEqual({ status: EmailMessageStatus.SENT, sent: true, unrecoverable: false });
      expect(emailMessage.status).toBe(EmailMessageStatus.SENT);
      expect(emailMessage.providerMessageId).toBe('brevo-message-1');
      expect(emailMessage.provider).toBe('brevo');
    });

    it('sends an in-flight message whose stored first_name predates the allowlist using the neutral greeting', async () => {
      const emailMessage = makeEmailMessage(null, 'john.doe');
      findByIdForUpdate.mockResolvedValue(emailMessage);
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));
      sendMail.mockResolvedValue({ provider: 'brevo', messageId: 'brevo-message-1', accepted: 1 });

      const result = await useCase.execute({ emailMessageId: 'email-message-1' });

      expect(result).toEqual({ status: EmailMessageStatus.SENT, sent: true, unrecoverable: false });
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({ params: expect.objectContaining({ first_name: 'cliente' }) as unknown }),
      );
    });

    it('decrypts the verification url envelope before calling the provider and discards it after sending', async () => {
      const emailMessage = makeVerificationMessage('enc:v1:k1:aXY:dGFn:Y2lwaGVy');
      findByIdForUpdate.mockResolvedValue(emailMessage);
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));
      decryptParam.mockReturnValue('https://app.danfy.com/verification-email?token=raw-token');
      sendMail.mockResolvedValue({ provider: 'brevo', messageId: 'provider-1', accepted: 1 });

      const result = await useCase.execute({ emailMessageId: emailMessage.id });

      expect(decryptParam).toHaveBeenCalledWith('enc:v1:k1:aXY:dGFn:Y2lwaGVy', 'email-verification:1:verification_url');
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          params: expect.objectContaining({
            verification_url: 'https://app.danfy.com/verification-email?token=raw-token',
          }) as unknown,
        }),
      );
      expect(result.sent).toBe(true);
      expect(emailMessage.status).toBe(EmailMessageStatus.SENT);
      expect(emailMessage.templateParams).not.toHaveProperty('verification_url');
    });

    it('sends a legacy plaintext verification url without decrypting it', async () => {
      const legacyUrl = 'https://app.danfy.com/verification-email?token=legacy-token';
      const emailMessage = makeVerificationMessage(legacyUrl);
      findByIdForUpdate.mockResolvedValue(emailMessage);
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));
      sendMail.mockResolvedValue({ provider: 'brevo', messageId: 'provider-1', accepted: 1 });

      await useCase.execute({ emailMessageId: emailMessage.id });

      expect(decryptParam).not.toHaveBeenCalled();
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          params: expect.objectContaining({ verification_url: legacyUrl }) as unknown,
        }),
      );
      expect(emailMessage.templateParams).not.toHaveProperty('verification_url');
    });

    it('fails permanently with a stable code, without sending or leaking values, when decryption fails', async () => {
      const envelope = 'enc:v1:k1:aXY:dGFn:Y2lwaGVy';
      const emailMessage = makeVerificationMessage(envelope);
      findByIdForUpdate.mockResolvedValue(emailMessage);
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));
      decryptParam.mockImplementation(() => {
        throw new EmailTemplateParamsDecryptionError();
      });

      const result = await useCase.execute({ emailMessageId: emailMessage.id });

      expect(result).toEqual({ status: EmailMessageStatus.FAILED_PERMANENT, sent: false, unrecoverable: false });
      expect(sendMail).not.toHaveBeenCalled();
      expect(emailMessage.lastErrorCode).toBe('EMAIL_TEMPLATE_PARAMS_DECRYPTION_FAILED');
      expect(emailMessage.lastErrorMessage).not.toContain(envelope);
      expect(emailMessage.templateParams).not.toHaveProperty('verification_url');
    });

    it('marks retryable failures and rethrows so BullMQ can retry', async () => {
      const emailMessage = makeEmailMessage();
      const error = MailError.providerTimeout('timeout');
      findByIdForUpdate.mockResolvedValue(emailMessage);
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));
      sendMail.mockRejectedValue(error);

      await expect(useCase.execute({ emailMessageId: 'email-message-1' })).rejects.toBe(error);

      expect(emailMessage.status).toBe(EmailMessageStatus.FAILED_RETRYABLE);
      expect(emailMessage.attemptsCount).toBe(1);
      expect(emailMessage.lastErrorCode).toBe('MAIL_PROVIDER_TIMEOUT');
    });

    it('marks permanent failures without throwing retryable errors', async () => {
      const emailMessage = makeEmailMessage();
      findByIdForUpdate.mockResolvedValue(emailMessage);
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));
      sendMail.mockRejectedValue(MailError.invalidPayload('invalid template payload'));

      const result = await useCase.execute({ emailMessageId: 'email-message-1' });

      expect(result).toEqual({ status: EmailMessageStatus.FAILED_PERMANENT, sent: false, unrecoverable: false });
      expect(emailMessage.status).toBe(EmailMessageStatus.FAILED_PERMANENT);
      expect(emailMessage.attemptsCount).toBe(1);
      expect(emailMessage.lastErrorCode).toBe('MAIL_INVALID_PAYLOAD');
    });

    it('marks invalid persisted template params as permanent without calling MailService', async () => {
      const validMessage = makeEmailMessage();
      const emailMessage = EmailMessage.reconstitute(
        {
          type: validMessage.type,
          recipientEmail: validMessage.recipientEmail,
          recipientName: validMessage.recipientName,
          provider: null,
          templateKey: validMessage.templateKey,
          templateVersion: validMessage.templateVersion,
          templateParams: { first_name: 'Daniel' },
          idempotencyKey: validMessage.idempotencyKey,
          status: EmailMessageStatus.PENDING,
          providerMessageId: null,
          attemptsCount: 0,
          lastErrorCode: null,
          lastErrorMessage: null,
          processingAt: null,
          sentAt: null,
          failedAt: null,
          deliverBefore: null,
          createdAt: validMessage.createdAt,
          updatedAt: validMessage.updatedAt,
        },
        validMessage.id,
      );
      findByIdForUpdate.mockResolvedValue(emailMessage);
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));

      const result = await useCase.execute({ emailMessageId: emailMessage.id });

      expect(result).toEqual({ status: EmailMessageStatus.FAILED_PERMANENT, sent: false, unrecoverable: false });
      expect(emailMessage.lastErrorCode).toBe('EMAIL_TEMPLATE_PARAMS_INVALID');
      expect(sendMail).not.toHaveBeenCalled();
    });

    it('sanitizes unexpected errors before persistence and retry logging', async () => {
      const emailMessage = makeEmailMessage();
      findByIdForUpdate.mockResolvedValue(emailMessage);
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));
      sendMail.mockRejectedValue(new Error('verification_url=https://example.com?token=must-not-leak'));

      const execution = useCase.execute({ emailMessageId: 'email-message-1' });

      await expect(execution).rejects.toMatchObject({ code: 'MAIL_PROVIDER_UNKNOWN' });
      expect(emailMessage.status).toBe(EmailMessageStatus.FAILED_RETRYABLE);
      expect(emailMessage.lastErrorMessage).toBe('Mail provider failed unexpectedly.');
      expect(emailMessage.lastErrorMessage).not.toContain('must-not-leak');
    });

    it('does not send terminal messages again', async () => {
      const emailMessage = makeEmailMessage();
      emailMessage.markProcessing();
      emailMessage.markSent('brevo', 'brevo-message-1');
      findByIdForUpdate.mockResolvedValue(emailMessage);

      const result = await useCase.execute({ emailMessageId: 'email-message-1' });

      expect(result).toEqual({ status: EmailMessageStatus.SENT, sent: true, unrecoverable: false });
      expect(sendMail).not.toHaveBeenCalled();
    });

    it('cancels a message at the exact delivery deadline without calling MailService', async () => {
      const deadline = new Date('2026-01-01T10:10:00.000Z');
      const emailMessage = makeEmailMessage(deadline);
      findByIdForUpdate.mockResolvedValue(emailMessage);
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));

      const result = await useCase.execute({ emailMessageId: emailMessage.id, now: deadline });

      expect(result).toEqual({
        status: EmailMessageStatus.CANCELED,
        sent: false,
        unrecoverable: true,
      });
      expect(emailMessage.lastErrorCode).toBe('EMAIL_MESSAGE_DELIVERY_DEADLINE_EXCEEDED');
      expect(sendMail).not.toHaveBeenCalled();
    });

    it('allows provider dispatch one millisecond before the delivery deadline', async () => {
      const deadline = new Date('2026-01-01T10:10:00.000Z');
      const emailMessage = makeEmailMessage(deadline);
      findByIdForUpdate.mockResolvedValue(emailMessage);
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));
      sendMail.mockResolvedValue({ provider: 'brevo', messageId: 'provider-1', accepted: 1 });

      await expect(
        useCase.execute({ emailMessageId: emailMessage.id, now: new Date(deadline.getTime() - 1) }),
      ).resolves.toMatchObject({ sent: true, unrecoverable: false });
      expect(sendMail).toHaveBeenCalledTimes(1);
    });

    it('revalidates the deadline after locking and cancels when it expires before provider dispatch', async () => {
      const deadline = new Date('2026-01-01T10:10:00.000Z');
      const emailMessage = makeEmailMessage(deadline);
      jest
        .spyOn(Date, 'now')
        .mockReturnValueOnce(deadline.getTime() - 2)
        .mockReturnValueOnce(deadline.getTime() - 1)
        .mockReturnValue(deadline.getTime());
      findByIdForUpdate.mockResolvedValue(emailMessage);
      saveEmailMessage.mockImplementation(message => Promise.resolve(message));

      const result = await useCase.execute({ emailMessageId: emailMessage.id });

      expect(result).toEqual({
        status: EmailMessageStatus.CANCELED,
        sent: false,
        unrecoverable: true,
      });
      expect(findByIdForUpdate).toHaveBeenCalledTimes(3);
      expect(emailMessage.lastErrorCode).toBe('EMAIL_MESSAGE_DELIVERY_DEADLINE_EXCEEDED');
      expect(sendMail).not.toHaveBeenCalled();
    });
  });
});
