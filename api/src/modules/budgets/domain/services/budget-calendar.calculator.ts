import {
  BUDGET_YEAR_MONTH_REGEX,
  resolveSupportedUserTimezone,
  SupportedUserTimezone,
} from '@/common/models/constants';
import { BudgetPeriodType } from '@/modules/budgets/domain/enums';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';

export interface ResolveBudgetCalendarInput {
  yearMonth?: string;
  timezone: SupportedUserTimezone;
  now?: Date;
}

export interface BudgetCalendarContext {
  yearMonth: string;
  periodType: BudgetPeriodType;
  timezone: SupportedUserTimezone;
  referenceDate: string;
  currentYearMonth: string;
  monthStart: string;
  monthEnd: string;
  daysInMonth: number;
  dayOfMonth: number;
  remainingDays: number;
  timeElapsedRatio: number;
}

function roundRatio4(numerator: number, denominator: number): number {
  return Math.round((numerator / denominator) * 10000) / 10000;
}

function extractLocalDateParts(
  now: Date,
  timezone: SupportedUserTimezone,
): { year: string; month: string; day: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find(part => part.type === 'year')?.value;
  const month = parts.find(part => part.type === 'month')?.value;
  const day = parts.find(part => part.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new InvalidBudgetError('Unable to resolve reference date parts for timezone.');
  }

  return { year, month, day };
}

export function resolveBudgetCalendar(input: ResolveBudgetCalendarInput): BudgetCalendarContext {
  const now = input.now ?? new Date();
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new InvalidBudgetError('Reference instant must be a valid Date.');
  }

  const timezone = resolveSupportedUserTimezone(input.timezone);
  const { year: refYear, month: refMonth, day: refDay } = extractLocalDateParts(now, timezone);

  const referenceDate = `${refYear}-${refMonth}-${refDay}`;
  const currentYearMonth = `${refYear}-${refMonth}`;
  const yearMonth = input.yearMonth ?? currentYearMonth;

  if (typeof yearMonth !== 'string' || !BUDGET_YEAR_MONTH_REGEX.test(yearMonth)) {
    throw new InvalidBudgetError('Budget yearMonth must be a valid YYYY-MM string between 1000-01 and 9999-12.');
  }

  const [targetYearStr, targetMonthStr] = yearMonth.split('-');
  const targetYear = Number(targetYearStr);
  const targetMonth = Number(targetMonthStr);
  const daysInMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const monthStart = `${yearMonth}-01`;
  const monthEnd = `${yearMonth}-${String(daysInMonth).padStart(2, '0')}`;

  let periodType: BudgetPeriodType;
  let dayOfMonth: number;
  let remainingDays: number;

  if (yearMonth === currentYearMonth) {
    periodType = BudgetPeriodType.CURRENT;
    dayOfMonth = Number(refDay);
    remainingDays = daysInMonth - dayOfMonth + 1;
  } else if (yearMonth < currentYearMonth) {
    periodType = BudgetPeriodType.PAST;
    dayOfMonth = daysInMonth;
    remainingDays = 0;
  } else {
    periodType = BudgetPeriodType.FUTURE;
    dayOfMonth = 0;
    remainingDays = 0;
  }

  return {
    yearMonth,
    periodType,
    timezone,
    referenceDate,
    currentYearMonth,
    monthStart,
    monthEnd,
    daysInMonth,
    dayOfMonth,
    remainingDays,
    timeElapsedRatio: roundRatio4(dayOfMonth, daysInMonth),
  };
}

export class BudgetCalendarCalculator {
  static resolve(input: ResolveBudgetCalendarInput): BudgetCalendarContext {
    return resolveBudgetCalendar(input);
  }
}
