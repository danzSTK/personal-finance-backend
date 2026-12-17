import {
  resolveEmailGreetingName,
  resolveEmailRecipientName,
} from '@/modules/notifications/application/templates/email-greeting-name';
import { EMAIL_GREETING_FALLBACK_NAME } from '@/modules/notifications/domain/constants/email-greeting.constants';

describe('email greeting name', () => {
  describe('resolveEmailGreetingName', () => {
    it('uses a valid first name trimmed', () => {
      expect(resolveEmailGreetingName(' José ', 'jose@example.com')).toBe('José');
    });

    it('falls back to the neutral greeting for a legacy first name outside the allowlist', () => {
      expect(resolveEmailGreetingName('Sua conta foi suspensa http://golpe.com', 'vitima@example.com')).toBe(
        EMAIL_GREETING_FALLBACK_NAME,
      );
    });

    it.each([null, undefined, '   '])('uses a valid e-mail local part when the name is %p', firstName => {
      expect(resolveEmailGreetingName(firstName, 'maria@example.com')).toBe('maria');
    });

    it.each(['joao.silva@example.com', 'a@example.com', 'user+tag@example.com', 'http//x@example.com'])(
      'falls back to the neutral greeting when the local part of %s is outside the allowlist',
      email => {
        expect(resolveEmailGreetingName(null, email)).toBe(EMAIL_GREETING_FALLBACK_NAME);
      },
    );
  });

  describe('resolveEmailRecipientName', () => {
    it('keeps a valid name and drops legacy free text', () => {
      expect(resolveEmailRecipientName('Ana-Maria')).toBe('Ana-Maria');
      expect(resolveEmailRecipientName('Veja http://golpe.com')).toBeNull();
      expect(resolveEmailRecipientName(null)).toBeNull();
    });
  });
});
