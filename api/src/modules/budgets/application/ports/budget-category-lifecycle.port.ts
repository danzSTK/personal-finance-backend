import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';

export interface BudgetHierarchyConflictDetail {
  yearMonth: string;
  parentCategoryId: string;
  parentLimitCents: number;
  projectedChildrenSumCents: number;
}

export type ValidateAndMoveBudgetsForMergeResult =
  | { ok: true; movedCount: number }
  | { ok: false; reason: 'SAME_MONTH_CONFLICT'; conflictingYearMonths: string[] }
  | { ok: false; reason: 'HIERARCHY_LIMIT_EXCEEDED'; conflicts: BudgetHierarchyConflictDetail[] };

export type ValidateMoveParentForBudgetsResult =
  | { ok: true }
  | { ok: false; conflicts: BudgetHierarchyConflictDetail[] };

export abstract class BudgetCategoryLifecyclePort {
  abstract countByCategoryId(
    categoryId: string,
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<number>;

  abstract findTargetParentIdForLock(
    targetCategoryId: string,
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<string | null>;

  abstract validateAndMoveBudgetsForMerge(
    input: {
      userId: string;
      sourceCategoryId: string;
      targetCategoryId: string;
      targetParentId: string | null;
    },
    options: Required<IRepositoryOptions>,
  ): Promise<ValidateAndMoveBudgetsForMergeResult>;

  abstract validateMoveParentForBudgets(
    input: {
      userId: string;
      categoryId: string;
      newParentId: string;
    },
    options: Required<IRepositoryOptions>,
  ): Promise<ValidateMoveParentForBudgetsResult>;
}
