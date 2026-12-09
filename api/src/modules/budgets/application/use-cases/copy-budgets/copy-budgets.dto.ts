import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { BudgetCopySkipReason } from '@/modules/budgets/domain/enums';

export interface CopyBudgetsUseCaseInput {
  userId: string;
  sourceYearMonth: string;
  targetYearMonth: string;
}

export interface CopyBudgetsCopiedItem {
  id: string;
  categoryId: string;
  categoryDisplayName: string;
  yearMonth: string;
  limitCents: number;
}

export interface CopyBudgetsSkippedItem {
  categoryId: string;
  categoryDisplayName: string;
  limitCents: number;
  reason: BudgetCopySkipReason;
  message: string;
}

export interface CopyBudgetsUseCaseOutput {
  object: typeof RESPONSE_OBJECT_TYPES.BUDGET_COPY_RESULT;
  sourceYearMonth: string;
  targetYearMonth: string;
  copiedCount: number;
  skippedCount: number;
  skippedExistingCount: number;
  skippedArchivedCount: number;
  skippedConflictCount: number;
  copied: CopyBudgetsCopiedItem[];
  skipped: CopyBudgetsSkippedItem[];
}
