import { AccountType } from '@/common/models/enums';
import { Account } from '@/modules/accounts/domain/entities/account.entity';
import { AccountArchivedMutationError, InvalidAccountError } from '@/modules/accounts/domain/errors';
import { randomUUID } from 'node:crypto';

describe('Account entity', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const templateId = '22222222-2222-4222-a222-222222222222';
  const nextTemplateId = '33333333-3333-4333-a333-333333333333';

  const makeProps = (overrides?: Partial<Parameters<typeof Account.create>[0]>) => ({
    userId,
    name: 'Conta Principal',
    type: AccountType.BANK,
    initialBalanceCents: 0,
    templateId,
    includeInTotal: true,
    isArchived: false,
    isDefault: false,
    createdAt: new Date('2026-08-29T10:00:00.000Z'),
    updatedAt: new Date('2026-08-29T10:00:00.000Z'),
    ...overrides,
  });

  it('requires a non-empty templateId on creation', () => {
    expect(() => Account.create(makeProps({ templateId: '   ' }), randomUUID())).toThrow(InvalidAccountError);
  });

  it('updates templateId via changeTemplate when active and templateId changes', () => {
    const account = Account.create(makeProps(), randomUUID());
    const previousUpdatedAt = account.updatedAt;

    account.changeTemplate(nextTemplateId);

    expect(account.templateId).toBe(nextTemplateId);
    expect(account.updatedAt.getTime()).toBeGreaterThanOrEqual(previousUpdatedAt.getTime());
  });

  it('is a no-op when changeTemplate receives the current templateId', () => {
    const account = Account.create(makeProps(), randomUUID());
    const previousUpdatedAt = account.updatedAt;

    account.changeTemplate(templateId);

    expect(account.templateId).toBe(templateId);
    expect(account.updatedAt).toBe(previousUpdatedAt);
  });

  it('rejects blank templateId or archived account mutations on changeTemplate', () => {
    const activeAccount = Account.create(makeProps(), randomUUID());
    expect(() => activeAccount.changeTemplate('   ')).toThrow(InvalidAccountError);

    const archivedAccount = Account.reconstitute(makeProps({ isArchived: true }), randomUUID());
    expect(() => archivedAccount.changeTemplate(nextTemplateId)).toThrow(AccountArchivedMutationError);
  });
});
