import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import {
  BudgetCategoryLifecyclePort,
  BudgetHierarchyConflictDetail,
  ValidateAndMoveBudgetsForMergeResult,
  ValidateMoveParentForBudgetsResult,
} from '@/modules/budgets/application/ports';
import { BudgetOrmEntity } from '@/modules/budgets/infrastructure/persistence/model/budget-orm.entity';
import { toSafeCents } from '@/common/utils/safe-cents.util';
import { Injectable } from '@nestjs/common';

interface CountRow {
  total: number | string;
}

interface ParentIdRow {
  parent_id: string | null;
}

interface SameMonthConflictRow {
  year_month: string;
}

interface HierarchyConflictRow {
  year_month: string;
  parent_category_id: string;
  parent_limit_cents: string | number;
  projected_children_sum_cents: string | number;
}

function mapConflictRows(rows: HierarchyConflictRow[]): BudgetHierarchyConflictDetail[] {
  return rows.map(row => ({
    yearMonth: row.year_month,
    parentCategoryId: row.parent_category_id,
    parentLimitCents: toSafeCents(row.parent_limit_cents, 'parent_limit_cents'),
    projectedChildrenSumCents: toSafeCents(row.projected_children_sum_cents, 'projected_children_sum_cents'),
  }));
}

@Injectable()
export class BudgetCategoryLifecycleAdapter extends BudgetCategoryLifecyclePort {
  async countByCategoryId(categoryId: string, userId: string, options: Required<IRepositoryOptions>): Promise<number> {
    const rows = await options.manager.query<CountRow[]>(
      `
        SELECT COUNT(*)::int AS "total"
        FROM "budgets"
        WHERE "category_id" = $1
          AND "user_id" = $2
      `,
      [categoryId, userId],
    );

    return toSafeCents(rows[0]?.total ?? 0, 'BudgetCategoryLifecycleAdapter.countByCategoryId');
  }

  async findTargetParentIdForLock(
    targetCategoryId: string,
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<string | null> {
    const rows = await options.manager.query<ParentIdRow[]>(
      `
        SELECT "parent_id"
        FROM "categories"
        WHERE "id" = $1
          AND "user_id" = $2
        LIMIT 1
      `,
      [targetCategoryId, userId],
    );

    return rows[0]?.parent_id ?? null;
  }

  async validateAndMoveBudgetsForMerge(
    input: {
      userId: string;
      sourceCategoryId: string;
      targetCategoryId: string;
      targetParentId: string | null;
    },
    options: Required<IRepositoryOptions>,
  ): Promise<ValidateAndMoveBudgetsForMergeResult> {
    const { userId, sourceCategoryId, targetCategoryId, targetParentId } = input;

    // Caso C: conflito de mesmo mes entre source e target
    const sameMonthRows = await options.manager.query<SameMonthConflictRow[]>(
      `
        SELECT b_source."year_month"
        FROM "budgets" b_source
        INNER JOIN "budgets" b_target
          ON b_target."user_id" = b_source."user_id"
         AND b_target."category_id" = $3
         AND b_target."year_month" = b_source."year_month"
        WHERE b_source."user_id" = $1
          AND b_source."category_id" = $2
        ORDER BY b_source."year_month" ASC
      `,
      [userId, sourceCategoryId, targetCategoryId],
    );

    if (sameMonthRows.length > 0) {
      return {
        ok: false,
        reason: 'SAME_MONTH_CONFLICT',
        conflictingYearMonths: sameMonthRows.map(row => row.year_month),
      };
    }

    if (targetParentId !== null) {
      // Caso A: target e subcategoria; excluir sourceCategoryId evita contagem dupla quando source e irmã sob o mesmo pai
      const caseARows = await options.manager.query<HierarchyConflictRow[]>(
        `
          SELECT
            b_source."year_month" AS "year_month",
            b_parent."category_id" AS "parent_category_id",
            b_parent."limit_cents" AS "parent_limit_cents",
            (COALESCE(SUM(b_child."limit_cents"), 0) + b_source."limit_cents"::numeric)::text AS "projected_children_sum_cents"
          FROM "budgets" b_source
          INNER JOIN "budgets" b_parent
            ON b_parent."user_id" = $1
           AND b_parent."category_id" = $3
           AND b_parent."year_month" = b_source."year_month"
          LEFT JOIN "categories" c_child
            ON c_child."user_id" = $1
           AND c_child."parent_id" = $3
           AND c_child."id" <> $2
          LEFT JOIN "budgets" b_child
            ON b_child."user_id" = $1
           AND b_child."category_id" = c_child."id"
           AND b_child."year_month" = b_source."year_month"
          WHERE b_source."user_id" = $1
            AND b_source."category_id" = $2
          GROUP BY b_source."year_month", b_parent."category_id", b_parent."limit_cents", b_source."limit_cents"
          HAVING (COALESCE(SUM(b_child."limit_cents"), 0) + b_source."limit_cents"::numeric) > b_parent."limit_cents"::numeric
          ORDER BY b_source."year_month" ASC
        `,
        [userId, sourceCategoryId, targetParentId],
      );

      if (caseARows.length > 0) {
        return {
          ok: false,
          reason: 'HIERARCHY_LIMIT_EXCEEDED',
          conflicts: mapConflictRows(caseARows),
        };
      }
    } else {
      // Caso B: target e raiz sem orcamento no mes, mas pode ter filhas orçadas; excluir sourceCategoryId caso source fosse filha de target
      const caseBRows = await options.manager.query<HierarchyConflictRow[]>(
        `
          SELECT
            b_source."year_month" AS "year_month",
            $3::uuid AS "parent_category_id",
            b_source."limit_cents" AS "parent_limit_cents",
            COALESCE(SUM(b_child."limit_cents"), 0)::text AS "projected_children_sum_cents"
          FROM "budgets" b_source
          INNER JOIN "categories" c_child
            ON c_child."user_id" = $1
           AND c_child."parent_id" = $3
           AND c_child."id" <> $2
          INNER JOIN "budgets" b_child
            ON b_child."user_id" = $1
           AND b_child."category_id" = c_child."id"
           AND b_child."year_month" = b_source."year_month"
          WHERE b_source."user_id" = $1
            AND b_source."category_id" = $2
          GROUP BY b_source."year_month", b_source."limit_cents"
          HAVING COALESCE(SUM(b_child."limit_cents"), 0) > b_source."limit_cents"::numeric
          ORDER BY b_source."year_month" ASC
        `,
        [userId, sourceCategoryId, targetCategoryId],
      );

      if (caseBRows.length > 0) {
        return {
          ok: false,
          reason: 'HIERARCHY_LIMIT_EXCEEDED',
          conflicts: mapConflictRows(caseBRows),
        };
      }
    }

    const updateResult = await options.manager
      .createQueryBuilder()
      .update(BudgetOrmEntity)
      .set({ category_id: targetCategoryId })
      .where('user_id = :userId', { userId })
      .andWhere('category_id = :sourceCategoryId', { sourceCategoryId })
      .execute();

    return {
      ok: true,
      movedCount: updateResult.affected ?? 0,
    };
  }

  async validateMoveParentForBudgets(
    input: {
      userId: string;
      categoryId: string;
      newParentId: string;
    },
    options: Required<IRepositoryOptions>,
  ): Promise<ValidateMoveParentForBudgetsResult> {
    const { userId, categoryId, newParentId } = input;

    const conflictRows = await options.manager.query<HierarchyConflictRow[]>(
      `
        SELECT
          b_parent."year_month" AS "year_month",
          b_parent."category_id" AS "parent_category_id",
          b_parent."limit_cents" AS "parent_limit_cents",
          (COALESCE(SUM(b_child."limit_cents"), 0) + b_moved."limit_cents"::numeric)::text AS "projected_children_sum_cents"
        FROM "budgets" b_moved
        INNER JOIN "budgets" b_parent
          ON b_parent."user_id" = $1
         AND b_parent."category_id" = $3
         AND b_parent."year_month" = b_moved."year_month"
        LEFT JOIN "categories" c_child
          ON c_child."user_id" = $1
         AND c_child."parent_id" = $3
         AND c_child."id" <> $2
        LEFT JOIN "budgets" b_child
          ON b_child."user_id" = $1
         AND b_child."category_id" = c_child."id"
         AND b_child."year_month" = b_moved."year_month"
        WHERE b_moved."user_id" = $1
          AND b_moved."category_id" = $2
        GROUP BY b_parent."year_month", b_parent."category_id", b_parent."limit_cents", b_moved."limit_cents"
        HAVING (COALESCE(SUM(b_child."limit_cents"), 0) + b_moved."limit_cents"::numeric) > b_parent."limit_cents"::numeric
        ORDER BY b_parent."year_month" ASC
      `,
      [userId, categoryId, newParentId],
    );

    if (conflictRows.length > 0) {
      return {
        ok: false,
        conflicts: mapConflictRows(conflictRows),
      };
    }

    return { ok: true };
  }
}
