import { AccountOrmEntity } from '@/modules/accounts/infrastructure/persistence/account.entity';
import { AccountTemplateOrmEntity } from '@/modules/accounts/infrastructure/persistence/account-template-orm.entity';
import { AssetOrmEntity } from '@/modules/assets/infrastructure/persistence/asset-orm.entity';
import { BudgetOrmEntity } from '@/modules/budgets/infrastructure/persistence/model/budget-orm.entity';
import { EmailMessageOrmEntity } from '@/modules/notifications/infrastructure/persistence/email-message-orm.entity';
import { EmailVerificationChallengeOrmEntity } from '@/modules/auth/infrastructure/persistence/email-verification-challenge-orm.entity';
import { PasswordChangeEventOrmEntity } from '@/modules/auth/infrastructure/persistence/password-change-event-orm.entity';
import { TransactionOrmEntity } from '@/modules/transactions/infrastructure/persistence/transaction-orm.entity';
import { TransactionAttachmentOrmEntity } from '@/modules/transactions/infrastructure/persistence/transaction-attachment-orm.entity';
import { FiscalNoteOrmEntity } from '@/modules/fiscal-notes/infrastructure/persistence/fiscal-note-orm.entity';
import { FiscalNoteItemOrmEntity } from '@/modules/fiscal-notes/infrastructure/persistence/fiscal-note-item-orm.entity';
import { FiscalNotePaymentOrmEntity } from '@/modules/fiscal-notes/infrastructure/persistence/fiscal-note-payment-orm.entity';
import { CategoryOrmEntity } from '../modules/categories/infrastructure/persistence/model/category.entity';
import { AuthProviderOrmEntity } from '../modules/users/infrastructure/persistence/auth-provider-orm.entity';
import { UserOrmEntity } from '../modules/users/infrastructure/persistence/user-orm-entity';
import { OutboxMessageOrmEntity } from '../shared/outbox';

export const ENTITIES = [
  UserOrmEntity,
  AuthProviderOrmEntity,
  AccountOrmEntity,
  AccountTemplateOrmEntity,
  AssetOrmEntity,
  CategoryOrmEntity,
  BudgetOrmEntity,
  TransactionOrmEntity,
  TransactionAttachmentOrmEntity,
  FiscalNoteOrmEntity,
  FiscalNoteItemOrmEntity,
  FiscalNotePaymentOrmEntity,
  EmailMessageOrmEntity,
  EmailVerificationChallengeOrmEntity,
  PasswordChangeEventOrmEntity,
  OutboxMessageOrmEntity,
];
