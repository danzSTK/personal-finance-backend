import { Email } from '@/common/domain/value-objects/email.value-object';
import { UserStatus } from '@/common/models/enums';
import { InvalidUserError } from '@/modules/users/domain/errors/invalid-user.error';
import { User, UserProps } from '@/modules/users/domain/entities/user.entity';
import { randomUUID } from 'node:crypto';

describe('User firstName', () => {
  const buildProps = (firstName: string | null): UserProps => ({
    userName: null,
    firstName,
    lastName: null,
    email: Email.reconstitute('user@example.com'),
    status: UserStatus.PENDING_EMAIL_VERIFICATION,
    avatarAssetId: null,
    authProviders: [],
    createdAt: new Date('2026-07-30T10:00:00.000Z'),
    updatedAt: new Date('2026-07-30T10:00:00.000Z'),
  });
  const legacyFirstName = 'Sua conta foi suspensa http://golpe.com';
  const invalidNames = [legacyFirstName, '<b>Ana</b>', 'Ana/Maria', 'Ana\nMaria', 'Ana2', 'A', 'a'.repeat(51)];

  describe('create', () => {
    it.each(['José', 'Ana-Maria', "D'Ávila", 'Müller', 'João Pedro'])('accepts %s', firstName => {
      expect(User.create(buildProps(firstName), randomUUID()).firstName).toBe(firstName);
    });

    it('trims the stored name and accepts null', () => {
      expect(User.create(buildProps('  José '), randomUUID()).firstName).toBe('José');
      expect(User.create(buildProps(null), randomUUID()).firstName).toBeNull();
    });

    it.each(invalidNames)('rejects %p with InvalidUserError', firstName => {
      expect(() => User.create(buildProps(firstName), randomUUID())).toThrow(InvalidUserError);
    });
  });

  describe('changerFirstName', () => {
    it('updates to a valid name', () => {
      const user = User.reconstitute(buildProps('Ana'), randomUUID());

      user.changerFirstName(' Ana-Maria ');

      expect(user.firstName).toBe('Ana-Maria');
    });

    it.each(invalidNames)('rejects %p and keeps the previous name', firstName => {
      const user = User.reconstitute(buildProps('Ana'), randomUUID());

      expect(() => user.changerFirstName(firstName)).toThrow(InvalidUserError);
      expect(user.firstName).toBe('Ana');
    });

    it('allows replacing a legacy invalid name with a valid one or null', () => {
      const user = User.reconstitute(buildProps(legacyFirstName), randomUUID());

      user.changerFirstName('Ana');
      expect(user.firstName).toBe('Ana');

      const another = User.reconstitute(buildProps(legacyFirstName), randomUUID());
      another.changerFirstName(null);
      expect(another.firstName).toBeNull();
    });
  });

  describe('reconstitute', () => {
    it('keeps a legacy name outside the allowlist untouched', () => {
      expect(User.reconstitute(buildProps(legacyFirstName), randomUUID()).firstName).toBe(legacyFirstName);
    });
  });
});
