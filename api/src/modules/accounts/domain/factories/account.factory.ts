import { AccountType } from '@/common/models/enums';
import { Account } from '@/modules/accounts/domain/entities/account.entity';
import { randomUUID } from 'node:crypto';

interface CreateManualAccountInput {
  userId: string;
  name: string;
  type: AccountType;
  initialBalanceCents?: number;
  templateId: string;
  includeInTotal?: boolean;
}

export class AccountFactory {
  static createManualAccount(data: CreateManualAccountInput, shouldSetAsDefault: boolean): Account {
    const now = new Date();

    return Account.create(
      {
        userId: data.userId,
        name: data.name,
        type: data.type,
        initialBalanceCents: data.initialBalanceCents ?? 0,
        templateId: data.templateId,
        includeInTotal: data.includeInTotal ?? true,
        isArchived: false,
        isDefault: shouldSetAsDefault,
        createdAt: now,
        updatedAt: now,
      },
      randomUUID(),
    );
  }

  static createDefaultCashAccount(userId: string, templateId: string): Account {
    const now = new Date();

    return Account.create(
      {
        userId,
        name: 'Carteira',
        type: AccountType.CASH,
        initialBalanceCents: 0,
        templateId,
        includeInTotal: true,
        isArchived: false,
        isDefault: true,
        createdAt: now,
        updatedAt: now,
      },
      randomUUID(),
    );
  }
}
