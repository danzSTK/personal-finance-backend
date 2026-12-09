import { ColorToken, IconKey } from '@/common/models/enums';
import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import {
  BudgetOverviewRow,
  CategoryMonthlyConsumptionRow,
  FuturePendingSnapshot,
  GetFuturePendingSnapshotInput,
  IBudgetOverviewQueryRepository,
  ListCategoryMonthlyConsumptionInput,
  OperationalCashSnapshot,
} from '@/modules/budgets/domain/repositories/budget-overview-query.repository.interface';
import { toSafeCents } from '@/modules/budgets/infrastructure/utils/safe-cents.util';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

interface RawBudgetOverviewRow {
  budget_id: string;
  category_id: string;
  year_month: string;
  limit_cents: string | number;
  created_at: Date | string;
  updated_at: Date | string;
  category_display_name: string;
  category_color_token: ColorToken | null;
  category_icon_key: IconKey | null;
  category_is_archived: boolean;
  category_sort_order: number | string;
  parent_id: string | null;
  parent_display_name: string | null;
  parent_color_token: ColorToken | null;
  parent_icon_key: IconKey | null;
  parent_is_archived: boolean | null;
}

interface RawCategoryMonthlyConsumptionRow {
  category_id: string;
  parent_id: string | null;
  spent_effective_cents: string | number;
  committed_pending_cents: string | number;
  transaction_count: number | string;
}

interface RawOperationalCashSnapshotRow {
  operational_balance_cents: string | number;
  reserve_balance_cents: string | number;
  pending_expenses_cents: string | number;
  pending_income_cents: string | number;
}

interface RawFuturePendingSnapshotRow {
  pending_expenses_cents: string | number;
  pending_income_cents: string | number;
}

@Injectable()
export class BudgetOverviewQueryRepository implements IBudgetOverviewQueryRepository {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async listBudgetsWithCategoriesByMonth(
    userId: string,
    yearMonth: string,
    options?: IRepositoryOptions,
  ): Promise<BudgetOverviewRow[]> {
    const executor = options?.manager ?? this.dataSource;

    const rows = await executor.query<RawBudgetOverviewRow[]>(
      `
        SELECT
          b."id" AS "budget_id",
          b."category_id",
          b."year_month",
          b."limit_cents",
          b."created_at",
          b."updated_at",
          c."display_name" AS "category_display_name",
          c."color_token" AS "category_color_token",
          c."icon_key" AS "category_icon_key",
          c."is_archived" AS "category_is_archived",
          c."sort_order" AS "category_sort_order",
          c."parent_id" AS "parent_id",
          p."display_name" AS "parent_display_name",
          p."color_token" AS "parent_color_token",
          p."icon_key" AS "parent_icon_key",
          p."is_archived" AS "parent_is_archived"
        FROM "budgets" b
        INNER JOIN "categories" c
          ON c."id" = b."category_id"
         AND c."user_id" = b."user_id"
        LEFT JOIN "categories" p
          ON p."id" = c."parent_id"
         AND p."user_id" = b."user_id"
        WHERE b."user_id" = $1
          AND b."year_month" = $2
        ORDER BY c."sort_order" ASC, c."display_name" ASC, b."created_at" ASC
      `,
      [userId, yearMonth],
    );

    return rows.map(row => ({
      budgetId: row.budget_id,
      categoryId: row.category_id,
      yearMonth: row.year_month,
      limitCents: toSafeCents(row.limit_cents, 'BudgetOverviewQueryRepository.limit_cents'),
      createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
      updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
      categoryDisplayName: row.category_display_name,
      categoryColorToken: row.category_color_token,
      categoryIconKey: row.category_icon_key,
      categoryIsArchived: Boolean(row.category_is_archived),
      categorySortOrder: Number(row.category_sort_order),
      parentId: row.parent_id,
      parentDisplayName: row.parent_display_name,
      parentColorToken: row.parent_color_token,
      parentIconKey: row.parent_icon_key,
      parentIsArchived: row.parent_is_archived === null ? null : Boolean(row.parent_is_archived),
    }));
  }

  async listCategoryMonthlyConsumption(
    input: ListCategoryMonthlyConsumptionInput,
    options?: IRepositoryOptions,
  ): Promise<CategoryMonthlyConsumptionRow[]> {
    if (input.budgetedCategoryIds.length === 0) {
      return [];
    }

    const executor = options?.manager ?? this.dataSource;

    const rows = await executor.query<RawCategoryMonthlyConsumptionRow[]>(
      `
        SELECT
          tx."category_id" AS "category_id",
          c."parent_id" AS "parent_id",
          COALESCE(SUM(CASE WHEN tx."status" = 'EFFECTIVE' THEN tx."amount_cents" ELSE 0 END), 0)::bigint AS "spent_effective_cents",
          COALESCE(SUM(CASE WHEN tx."status" = 'PENDING' THEN tx."amount_cents" ELSE 0 END), 0)::bigint AS "committed_pending_cents",
          COUNT(*)::int AS "transaction_count"
        FROM "transactions" tx
        INNER JOIN "categories" c
          ON c."id" = tx."category_id"
         AND c."user_id" = tx."user_id"
        WHERE tx."user_id" = $1
          AND tx."deleted_at" IS NULL
          AND tx."type" = 'EXPENSE'
          AND tx."status" IN ('EFFECTIVE', 'PENDING')
          AND tx."date" >= $2::date
          AND tx."date" <= $3::date
          AND (tx."category_id" = ANY($4::uuid[]) OR c."parent_id" = ANY($5::uuid[]))
        GROUP BY tx."category_id", c."parent_id"
      `,
      [input.userId, input.monthStart, input.monthEnd, input.budgetedCategoryIds, input.budgetedRootCategoryIds],
    );

    return rows.map(row => ({
      categoryId: row.category_id,
      parentId: row.parent_id,
      spentEffectiveCents: toSafeCents(
        row.spent_effective_cents,
        'BudgetOverviewQueryRepository.spent_effective_cents',
      ),
      committedPendingCents: toSafeCents(
        row.committed_pending_cents,
        'BudgetOverviewQueryRepository.committed_pending_cents',
      ),
      transactionCount: toSafeCents(row.transaction_count, 'BudgetOverviewQueryRepository.transaction_count'),
    }));
  }

  async getOperationalCashSnapshot(
    userId: string,
    monthEnd: string,
    options?: IRepositoryOptions,
  ): Promise<OperationalCashSnapshot> {
    const executor = options?.manager ?? this.dataSource;

    const rows = await executor.query<RawOperationalCashSnapshotRow[]>(
      `
        WITH target_accounts AS (
          SELECT
            account."id",
            account."account_type",
            account."initial_balance_cents"
          FROM "accounts" account
          WHERE account."user_id" = $1
            AND account."is_archived" = false
            AND account."include_in_total" = true
            AND account."account_type" IN ('BANK', 'CASH', 'INVESTMENT')
        ),
        movement_deltas AS (
          SELECT
            tx."account_id" AS "account_id",
            SUM(
              CASE
                WHEN tx."status" = 'EFFECTIVE' AND tx."type" = 'INCOME'
                  THEN tx."amount_cents"
                WHEN tx."status" = 'EFFECTIVE' AND tx."type" = 'EXPENSE'
                  THEN -tx."amount_cents"
                WHEN tx."status" = 'EFFECTIVE' AND tx."type" = 'TRANSFER'
                  THEN -tx."amount_cents"
                WHEN tx."status" = 'EFFECTIVE' AND tx."type" = 'ADJUSTMENT' AND tx."direction" = 'INCREASE'
                  THEN tx."amount_cents"
                WHEN tx."status" = 'EFFECTIVE' AND tx."type" = 'ADJUSTMENT' AND tx."direction" = 'DECREASE'
                  THEN -tx."amount_cents"
                ELSE 0
              END
            )::bigint AS "current_delta_cents"
          FROM "transactions" tx
          INNER JOIN target_accounts account ON account."id" = tx."account_id"
          WHERE tx."user_id" = $1
            AND tx."deleted_at" IS NULL
            AND tx."status" = 'EFFECTIVE'
          GROUP BY tx."account_id"

          UNION ALL

          SELECT
            tx."destination_account_id" AS "account_id",
            SUM(tx."amount_cents")::bigint AS "current_delta_cents"
          FROM "transactions" tx
          INNER JOIN target_accounts account ON account."id" = tx."destination_account_id"
          WHERE tx."user_id" = $1
            AND tx."deleted_at" IS NULL
            AND tx."type" = 'TRANSFER'
            AND tx."status" = 'EFFECTIVE'
            AND tx."destination_account_id" IS NOT NULL
          GROUP BY tx."destination_account_id"
        ),
        aggregated_deltas AS (
          SELECT
            "account_id",
            SUM("current_delta_cents")::bigint AS "current_delta_cents"
          FROM movement_deltas
          GROUP BY "account_id"
        ),
        account_balances AS (
          SELECT
            COALESCE(
              SUM(
                CASE
                  WHEN account."account_type" IN ('BANK', 'CASH')
                    THEN account."initial_balance_cents" + COALESCE(delta."current_delta_cents", 0)
                  ELSE 0
                END
              ),
              0
            )::bigint AS "operational_balance_cents",
            COALESCE(
              SUM(
                CASE
                  WHEN account."account_type" = 'INVESTMENT'
                    THEN account."initial_balance_cents" + COALESCE(delta."current_delta_cents", 0)
                  ELSE 0
                END
              ),
              0
            )::bigint AS "reserve_balance_cents"
          FROM target_accounts account
          LEFT JOIN aggregated_deltas delta ON delta."account_id" = account."id"
        ),
        operational_pending AS (
          SELECT
            COALESCE(
              SUM(CASE WHEN tx."type" = 'EXPENSE' THEN tx."amount_cents" ELSE 0 END),
              0
            )::bigint AS "pending_expenses_cents",
            COALESCE(
              SUM(CASE WHEN tx."type" = 'INCOME' THEN tx."amount_cents" ELSE 0 END),
              0
            )::bigint AS "pending_income_cents"
          FROM "transactions" tx
          INNER JOIN target_accounts account ON account."id" = tx."account_id"
          WHERE tx."user_id" = $1
            AND account."account_type" IN ('BANK', 'CASH')
            AND tx."deleted_at" IS NULL
            AND tx."status" = 'PENDING'
            AND tx."type" IN ('EXPENSE', 'INCOME')
            AND tx."date" <= $2::date
        )
        SELECT
          ab."operational_balance_cents",
          ab."reserve_balance_cents",
          op."pending_expenses_cents",
          op."pending_income_cents"
        FROM account_balances ab
        CROSS JOIN operational_pending op
      `,
      [userId, monthEnd],
    );

    const row = rows[0];

    return {
      operationalBalanceCents: toSafeCents(
        row?.operational_balance_cents ?? '0',
        'BudgetOverviewQueryRepository.operational_balance_cents',
      ),
      reserveBalanceCents: toSafeCents(
        row?.reserve_balance_cents ?? '0',
        'BudgetOverviewQueryRepository.reserve_balance_cents',
      ),
      pendingExpensesCents: toSafeCents(
        row?.pending_expenses_cents ?? '0',
        'BudgetOverviewQueryRepository.pending_expenses_cents',
      ),
      pendingIncomeCents: toSafeCents(
        row?.pending_income_cents ?? '0',
        'BudgetOverviewQueryRepository.pending_income_cents',
      ),
    };
  }

  async getFuturePendingSnapshot(
    input: GetFuturePendingSnapshotInput,
    options?: IRepositoryOptions,
  ): Promise<FuturePendingSnapshot> {
    const executor = options?.manager ?? this.dataSource;

    const rows = await executor.query<RawFuturePendingSnapshotRow[]>(
      `
        SELECT
          COALESCE(
            SUM(CASE WHEN tx."type" = 'EXPENSE' THEN tx."amount_cents" ELSE 0 END),
            0
          )::bigint AS "pending_expenses_cents",
          COALESCE(
            SUM(CASE WHEN tx."type" = 'INCOME' THEN tx."amount_cents" ELSE 0 END),
            0
          )::bigint AS "pending_income_cents"
        FROM "transactions" tx
        INNER JOIN "accounts" account ON account."id" = tx."account_id"
        WHERE tx."user_id" = $1
          AND account."user_id" = $1
          AND account."is_archived" = false
          AND account."include_in_total" = true
          AND account."account_type" IN ('BANK', 'CASH')
          AND tx."deleted_at" IS NULL
          AND tx."status" = 'PENDING'
          AND tx."type" IN ('EXPENSE', 'INCOME')
          AND tx."date" >= $2::date
          AND tx."date" <= $3::date
      `,
      [input.userId, input.monthStart, input.monthEnd],
    );

    const row = rows[0];

    return {
      pendingExpensesCents: toSafeCents(
        row?.pending_expenses_cents ?? '0',
        'BudgetOverviewQueryRepository.future_pending_expenses_cents',
      ),
      pendingIncomeCents: toSafeCents(
        row?.pending_income_cents ?? '0',
        'BudgetOverviewQueryRepository.future_pending_income_cents',
      ),
    };
  }
}
