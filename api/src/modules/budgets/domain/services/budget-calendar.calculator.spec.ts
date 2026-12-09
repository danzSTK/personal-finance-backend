import { BudgetPeriodType } from '@/modules/budgets/domain/enums';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';
import {
  BudgetCalendarCalculator,
  resolveBudgetCalendar,
} from '@/modules/budgets/domain/services/budget-calendar.calculator';

describe('BudgetCalendarCalculator', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('resolveBudgetCalendar', () => {
    it('resolves month turn at 21:30 BRT (00:30 UTC) differently for America/Sao_Paulo vs UTC', () => {
      const now = new Date('2027-01-01T00:30:00.000Z'); // 2026-12-31T21:30:00-03:00

      const spCalendar = resolveBudgetCalendar({
        timezone: 'America/Sao_Paulo',
        now,
      });

      expect(spCalendar).toEqual({
        yearMonth: '2026-12',
        periodType: BudgetPeriodType.CURRENT,
        timezone: 'America/Sao_Paulo',
        referenceDate: '2026-12-31',
        currentYearMonth: '2026-12',
        monthStart: '2026-12-01',
        monthEnd: '2026-12-31',
        daysInMonth: 31,
        dayOfMonth: 31,
        remainingDays: 1,
        timeElapsedRatio: 1,
      });

      const utcCalendar = BudgetCalendarCalculator.resolve({
        timezone: 'UTC',
        now,
      });

      expect(utcCalendar).toEqual({
        yearMonth: '2027-01',
        periodType: BudgetPeriodType.CURRENT,
        timezone: 'UTC',
        referenceDate: '2027-01-01',
        currentYearMonth: '2027-01',
        monthStart: '2027-01-01',
        monthEnd: '2027-01-31',
        daysInMonth: 31,
        dayOfMonth: 1,
        remainingDays: 31,
        timeElapsedRatio: 0.0323,
      });
    });

    it.each([
      { yearMonth: '2024-02', expectedDays: 29, expectedEnd: '2024-02-29' },
      { yearMonth: '2026-02', expectedDays: 28, expectedEnd: '2026-02-28' },
      { yearMonth: '2000-02', expectedDays: 29, expectedEnd: '2000-02-29' },
      { yearMonth: '2100-02', expectedDays: 28, expectedEnd: '2100-02-28' },
    ])('computes exact leap-year daysInMonth for $yearMonth', ({ yearMonth, expectedDays, expectedEnd }) => {
      const now = new Date('2026-06-15T15:00:00.000Z');
      const result = resolveBudgetCalendar({
        yearMonth,
        timezone: 'America/Sao_Paulo',
        now,
      });

      expect(result.daysInMonth).toBe(expectedDays);
      expect(result.monthStart).toBe(`${yearMonth}-01`);
      expect(result.monthEnd).toBe(expectedEnd);
    });

    it('sets remainingDays = 1 on the last day of the current month', () => {
      const now = new Date('2026-11-30T12:00:00.000Z');
      const result = resolveBudgetCalendar({
        yearMonth: '2026-11',
        timezone: 'America/Sao_Paulo',
        now,
      });

      expect(result.periodType).toBe(BudgetPeriodType.CURRENT);
      expect(result.dayOfMonth).toBe(30);
      expect(result.daysInMonth).toBe(30);
      expect(result.remainingDays).toBe(1);
      expect(result.timeElapsedRatio).toBe(1);
    });

    it('rounds timeElapsedRatio to 4 decimal places for display', () => {
      const now = new Date('2026-12-03T15:00:00.000Z');
      const result = resolveBudgetCalendar({
        timezone: 'America/Sao_Paulo',
        now,
      });

      expect(result.dayOfMonth).toBe(3);
      expect(result.daysInMonth).toBe(31);
      expect(result.remainingDays).toBe(29);
      expect(result.timeElapsedRatio).toBe(0.0968);
    });

    it('resolves PAST months with dayOfMonth = daysInMonth, remainingDays = 0, timeElapsedRatio = 1', () => {
      const now = new Date('2026-12-10T15:00:00.000Z');
      const result = resolveBudgetCalendar({
        yearMonth: '2026-11',
        timezone: 'America/Sao_Paulo',
        now,
      });

      expect(result.periodType).toBe(BudgetPeriodType.PAST);
      expect(result.currentYearMonth).toBe('2026-12');
      expect(result.dayOfMonth).toBe(30);
      expect(result.daysInMonth).toBe(30);
      expect(result.remainingDays).toBe(0);
      expect(result.timeElapsedRatio).toBe(1);
    });

    it('resolves FUTURE months with dayOfMonth = 0, remainingDays = 0, timeElapsedRatio = 0', () => {
      const now = new Date('2026-12-10T15:00:00.000Z');
      const result = resolveBudgetCalendar({
        yearMonth: '2027-02',
        timezone: 'America/Sao_Paulo',
        now,
      });

      expect(result.periodType).toBe(BudgetPeriodType.FUTURE);
      expect(result.currentYearMonth).toBe('2026-12');
      expect(result.dayOfMonth).toBe(0);
      expect(result.daysInMonth).toBe(28);
      expect(result.remainingDays).toBe(0);
      expect(result.timeElapsedRatio).toBe(0);
    });

    it('uses currentYearMonth when yearMonth is omitted', () => {
      const now = new Date('2026-08-18T12:00:00.000Z');
      const result = resolveBudgetCalendar({
        timezone: 'America/Sao_Paulo',
        now,
      });

      expect(result.yearMonth).toBe('2026-08');
      expect(result.periodType).toBe(BudgetPeriodType.CURRENT);
      expect(result.dayOfMonth).toBe(18);
      expect(result.remainingDays).toBe(14);
    });

    it('rejects invalid yearMonth values', () => {
      const now = new Date('2026-12-10T15:00:00.000Z');

      expect(() =>
        resolveBudgetCalendar({
          yearMonth: '0000-01',
          timezone: 'America/Sao_Paulo',
          now,
        }),
      ).toThrow(InvalidBudgetError);

      expect(() =>
        resolveBudgetCalendar({
          yearMonth: '2026-13',
          timezone: 'America/Sao_Paulo',
          now,
        }),
      ).toThrow(InvalidBudgetError);
    });
  });
});
