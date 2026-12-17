import { EmailMessageStatus, EmailMessageType } from '@/modules/notifications/domain/constants/email-message.constants';
import { EmailMessage } from '@/modules/notifications/domain/entities/email-message.entity';
import { InvalidEmailMessageError } from '@/modules/notifications/domain/errors';
import {
  EmailTemplateKey,
  EmailTemplateVersion,
} from '@/modules/notifications/domain/templates/email-template.contract';

const makeEmailMessage = (): EmailMessage =>
  EmailMessage.create(
    {
      type: EmailMessageType.WELCOME,
      recipientEmail: 'daniel@example.com',
      recipientName: 'Daniel',
      provider: null,
      templateKey: EmailTemplateKey.WELCOME,
      templateVersion: EmailTemplateVersion.V1,
      templateParams: {
        first_name: 'Daniel',
        dashboard_url: 'https://app.danfy.com/dashboard',
        support_url: 'https://danfy.com/suporte',
        support_url_label: 'Central de ajuda',
        preferences_url: 'https://app.danfy.com/settings/email-preferences',
      },
      idempotencyKey: 'email:welcome:user:user-1',
      providerMessageId: null,
      lastErrorCode: null,
      lastErrorMessage: null,
      processingAt: null,
      sentAt: null,
      failedAt: null,
      deliverBefore: null,
    },
    'email-message-1',
  );

const ENVELOPE = 'enc:v1:k1:aXY:dGFn:Y2lwaGVy';

const makeVerificationMessage = (verificationUrl: string = ENVELOPE): EmailMessage =>
  EmailMessage.create(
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
      providerMessageId: null,
      lastErrorCode: null,
      lastErrorMessage: null,
      processingAt: null,
      sentAt: null,
      failedAt: null,
      deliverBefore: null,
    },
    'email-message-2',
  );

describe('EmailMessage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('creates a pending email message intent', () => {
      const emailMessage = makeEmailMessage();

      expect(emailMessage.status).toBe(EmailMessageStatus.PENDING);
      expect(emailMessage.attemptsCount).toBe(0);
      expect(emailMessage.canBeEnqueued).toBe(true);
      expect(emailMessage.isTerminal).toBe(false);
    });

    it('rejects invalid recipient email', () => {
      expect(() =>
        EmailMessage.create(
          {
            type: EmailMessageType.WELCOME,
            recipientEmail: 'invalid-email',
            recipientName: null,
            provider: null,
            templateKey: EmailTemplateKey.WELCOME,
            templateVersion: EmailTemplateVersion.V1,
            templateParams: {},
            idempotencyKey: 'email:welcome:user:user-1',
            providerMessageId: null,
            lastErrorCode: null,
            lastErrorMessage: null,
            processingAt: null,
            sentAt: null,
            failedAt: null,
            deliverBefore: null,
          },
          'email-message-1',
        ),
      ).toThrow(InvalidEmailMessageError);
    });

    it('rejects a non-positive template version', () => {
      expect(() =>
        EmailMessage.create(
          {
            type: EmailMessageType.WELCOME,
            recipientEmail: 'daniel@example.com',
            recipientName: null,
            provider: null,
            templateKey: EmailTemplateKey.WELCOME,
            templateVersion: 0,
            templateParams: {},
            idempotencyKey: 'email:welcome:user:user-1',
            providerMessageId: null,
            lastErrorCode: null,
            lastErrorMessage: null,
            processingAt: null,
            sentAt: null,
            failedAt: null,
            deliverBefore: null,
          },
          'email-message-1',
        ),
      ).toThrow(InvalidEmailMessageError);
    });
  });

  describe('state transitions', () => {
    it('marks a message as processing and sent', () => {
      const emailMessage = makeEmailMessage();
      const processingAt = new Date('2026-01-01T10:00:00.000Z');
      const sentAt = new Date('2026-01-01T10:01:00.000Z');

      emailMessage.markProcessing(processingAt);
      emailMessage.markSent('brevo', 'brevo-message-1', sentAt);

      expect(emailMessage.status).toBe(EmailMessageStatus.SENT);
      expect(emailMessage.providerMessageId).toBe('brevo-message-1');
      expect(emailMessage.provider).toBe('brevo');
      expect(emailMessage.sentAt).toBe(sentAt);
      expect(emailMessage.processingAt).toBeNull();
      expect(emailMessage.isTerminal).toBe(true);
    });

    it('marks retryable failure and increments attempts', () => {
      const emailMessage = makeEmailMessage();
      const failedAt = new Date('2026-01-01T10:02:00.000Z');

      emailMessage.markProcessing();
      emailMessage.markFailed('MAIL_PROVIDER_TIMEOUT', 'Provider timeout.', true, failedAt);

      expect(emailMessage.status).toBe(EmailMessageStatus.FAILED_RETRYABLE);
      expect(emailMessage.attemptsCount).toBe(1);
      expect(emailMessage.lastErrorCode).toBe('MAIL_PROVIDER_TIMEOUT');
      expect(emailMessage.failedAt).toBe(failedAt);
      expect(emailMessage.canBeEnqueued).toBe(true);
    });

    it('does not allow canceling a sent message', () => {
      const emailMessage = makeEmailMessage();
      emailMessage.markProcessing();
      emailMessage.markSent('brevo', 'brevo-message-1');

      expect(() => emailMessage.cancel()).toThrow(InvalidEmailMessageError);
    });
  });

  describe('sensitive template params', () => {
    const expectedWithoutSensitive = {
      first_name: 'Daniel',
      expires_in_minutes: 15,
      support_url: 'https://danfy.com/suporte',
    };

    it.each([
      ['sent', (message: EmailMessage) => message.markSent('brevo', 'provider-1')],
      ['failed permanently', (message: EmailMessage) => message.markFailed('MAIL_INVALID_PAYLOAD', 'Invalid.', false)],
      ['canceled', (message: EmailMessage) => message.cancel('CODE', 'Canceled.')],
    ])('discards the verification url when the message is %s', (_label, transition) => {
      const message = makeVerificationMessage();
      message.markProcessing();

      transition(message);

      expect(message.isTerminal).toBe(true);
      expect(message.templateParams).toEqual(expectedWithoutSensitive);
    });

    it('keeps the verification url while the failure is retryable', () => {
      const message = makeVerificationMessage();
      message.markProcessing();

      message.markFailed('MAIL_PROVIDER_TIMEOUT', 'Provider timeout.', true);

      expect(message.status).toBe(EmailMessageStatus.FAILED_RETRYABLE);
      expect(message.templateParams).toHaveProperty('verification_url', ENVELOPE);
    });

    it('does not mutate the params object received on construction', () => {
      const message = makeVerificationMessage();
      const before = message.templateParams;

      message.markProcessing();
      message.markSent('brevo', null);

      expect(before).toHaveProperty('verification_url', ENVELOPE);
    });

    it('leaves templates without sensitive params untouched', () => {
      const message = makeEmailMessage();
      const params = { ...message.templateParams };

      message.markProcessing();
      message.markSent('brevo', null);

      expect(message.templateParams).toEqual(params);
    });
  });
});
