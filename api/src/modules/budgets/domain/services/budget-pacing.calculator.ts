import {
  BUDGET_ACCELERATED_LEAD_PERCENT,
  BUDGET_ACCELERATED_MIN_CONSUMED_PERCENT,
  BUDGET_LIMIT_CENTS_MAX,
  BUDGET_LIMIT_CENTS_MIN,
  BUDGET_WARNING_THRESHOLD_PERCENT,
} from '@/common/models/constants';
import { BudgetPacingStatus, BudgetPeriodType } from '@/modules/budgets/domain/enums';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';
import { BudgetCalendarContext } from '@/modules/budgets/domain/services/budget-calendar.calculator';

export interface ComputeBudgetMetricsInput {
  limitCents: number;
  spentEffectiveCents: number;
  committedPendingCents: number;
  transactionCount: number;
  calendar: Pick<BudgetCalendarContext, 'periodType' | 'dayOfMonth' | 'daysInMonth' | 'remainingDays'>;
}

export interface ComputedBudgetMetrics {
  spentEffectiveCents: number;
  committedPendingCents: number;
  consumedTotalCents: number;
  remainingCents: number;
  exceededCents: number;
  consumedRatio: number;
  status: BudgetPacingStatus;
  dailyAllowanceCents: number | null;
  transactionCount: number;
  averageTicketCents: number;
}

function assertNonNegativeSafeInteger(value: number, fieldName: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new InvalidBudgetError(`${fieldName} must be a non-negative safe integer.`);
  }
}

function classifyBudgetPacingStatus(input: {
  consumedTotalCents: number;
  limitCents: number;
  periodType: BudgetPeriodType;
  dayOfMonth: number;
  daysInMonth: number;
}): BudgetPacingStatus {
  const consumed = BigInt(input.consumedTotalCents);
  const limit = BigInt(input.limitCents);

  if (consumed > limit) {
    return BudgetPacingStatus.EXCEEDED;
  }

  if (consumed === limit) {
    return BudgetPacingStatus.LIMIT_REACHED;
  }

  if (consumed * 100n >= limit * BUDGET_WARNING_THRESHOLD_PERCENT) {
    return BudgetPacingStatus.WARNING;
  }

  if (input.periodType === BudgetPeriodType.CURRENT) {
    const day = BigInt(input.dayOfMonth);
    const days = BigInt(input.daysInMonth);
    const reachedMinimumFloor = consumed * 100n >= limit * BUDGET_ACCELERATED_MIN_CONSUMED_PERCENT;
    const reachedAcceleratedPace =
      consumed * days * 100n >= limit * (day * 100n + BUDGET_ACCELERATED_LEAD_PERCENT * days);

    if (reachedMinimumFloor && reachedAcceleratedPace) {
      return BudgetPacingStatus.WARNING;
    }
  }

  return BudgetPacingStatus.ON_TRACK;
}

export function computeBudgetMetrics(input: ComputeBudgetMetricsInput): ComputedBudgetMetrics {
  const { limitCents, spentEffectiveCents, committedPendingCents, transactionCount, calendar } = input;

  if (!Number.isSafeInteger(limitCents) || limitCents < BUDGET_LIMIT_CENTS_MIN || limitCents > BUDGET_LIMIT_CENTS_MAX) {
    throw new InvalidBudgetError(
      `limitCents must be a safe integer between ${BUDGET_LIMIT_CENTS_MIN} and ${BUDGET_LIMIT_CENTS_MAX}.`,
    );
  }

  assertNonNegativeSafeInteger(spentEffectiveCents, 'spentEffectiveCents');
  assertNonNegativeSafeInteger(committedPendingCents, 'committedPendingCents');
  assertNonNegativeSafeInteger(transactionCount, 'transactionCount');

  const consumedTotalCents = spentEffectiveCents + committedPendingCents;
  if (!Number.isSafeInteger(consumedTotalCents)) {
    throw new InvalidBudgetError('consumedTotalCents exceeded safe integer range.');
  }

  if (!Number.isSafeInteger(calendar.daysInMonth) || calendar.daysInMonth < 1) {
    throw new InvalidBudgetError('calendar.daysInMonth must be a positive safe integer.');
  }

  if (!Number.isSafeInteger(calendar.dayOfMonth) || calendar.dayOfMonth < 0) {
    throw new InvalidBudgetError('calendar.dayOfMonth must be a non-negative safe integer.');
  }

  if (
    calendar.periodType === BudgetPeriodType.CURRENT &&
    (!Number.isSafeInteger(calendar.remainingDays) || calendar.remainingDays < 1)
  ) {
    throw new InvalidBudgetError('calendar.remainingDays must be at least 1 for CURRENT period.');
  }

  const remainingCents = Math.max(0, limitCents - consumedTotalCents);
  const exceededCents = Math.max(0, consumedTotalCents - limitCents);
  const consumedRatio = Math.round((consumedTotalCents / limitCents) * 10000) / 10000;
  const dailyAllowanceCents =
    calendar.periodType === BudgetPeriodType.CURRENT ? Math.floor(remainingCents / calendar.remainingDays) : null;
  const averageTicketCents = transactionCount > 0 ? Math.round(consumedTotalCents / transactionCount) : 0;

  const status = classifyBudgetPacingStatus({
    consumedTotalCents,
    limitCents,
    periodType: calendar.periodType,
    dayOfMonth: calendar.dayOfMonth,
    daysInMonth: calendar.daysInMonth,
  });

  return {
    spentEffectiveCents,
    committedPendingCents,
    consumedTotalCents,
    remainingCents,
    exceededCents,
    consumedRatio,
    status,
    dailyAllowanceCents,
    transactionCount,
    averageTicketCents,
  };
}

export class BudgetPacingCalculator {
  static compute(input: ComputeBudgetMetricsInput): ComputedBudgetMetrics {
    return computeBudgetMetrics(input);
  }
}
