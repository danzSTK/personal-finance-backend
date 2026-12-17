import { BudgetPacingStatus, BudgetPeriodType } from '@/modules/budgets/domain/enums';
import { BudgetAmountOutOfRangeError, InvalidBudgetError } from '@/modules/budgets/domain/errors';
import {
  BudgetPacingCalculator,
  computeBudgetMetrics,
} from '@/modules/budgets/domain/services/budget-pacing.calculator';

describe('BudgetPacingCalculator', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('computeBudgetMetrics', () => {
    it('applies strict precedence EXCEEDED > LIMIT_REACHED > WARNING > ON_TRACK', () => {
      const calendar = {
        periodType: BudgetPeriodType.CURRENT,
        dayOfMonth: 1,
        daysInMonth: 31,
        remainingDays: 31,
      };

      const exceeded = computeBudgetMetrics({
        limitCents: 10000,
        spentEffectiveCents: 10001,
        committedPendingCents: 0,
        transactionCount: 1,
        calendar,
      });
      expect(exceeded.status).toBe(BudgetPacingStatus.EXCEEDED);
      expect(exceeded.remainingCents).toBe(0);
      expect(exceeded.exceededCents).toBe(1);

      const reached = computeBudgetMetrics({
        limitCents: 10000,
        spentEffectiveCents: 10000,
        committedPendingCents: 0,
        transactionCount: 1,
        calendar,
      });
      expect(reached.status).toBe(BudgetPacingStatus.LIMIT_REACHED);
      expect(reached.remainingCents).toBe(0);
      expect(reached.exceededCents).toBe(0);
      expect(reached.dailyAllowanceCents).toBe(0);

      const warning = computeBudgetMetrics({
        limitCents: 10000,
        spentEffectiveCents: 8000,
        committedPendingCents: 0,
        transactionCount: 1,
        calendar,
      });
      expect(warning.status).toBe(BudgetPacingStatus.WARNING);

      const onTrack = computeBudgetMetrics({
        limitCents: 10000,
        spentEffectiveCents: 2000,
        committedPendingCents: 0,
        transactionCount: 1,
        calendar,
      });
      expect(onTrack.status).toBe(BudgetPacingStatus.ON_TRACK);
    });

    it('classifies fixed bill 100% paid on day 1 as LIMIT_REACHED with dailyAllowanceCents = 0', () => {
      const metrics = BudgetPacingCalculator.compute({
        limitCents: 150000,
        spentEffectiveCents: 150000,
        committedPendingCents: 0,
        transactionCount: 1,
        calendar: {
          periodType: BudgetPeriodType.CURRENT,
          dayOfMonth: 1,
          daysInMonth: 31,
          remainingDays: 31,
        },
      });

      expect(metrics.status).toBe(BudgetPacingStatus.LIMIT_REACHED);
      expect(metrics.remainingCents).toBe(0);
      expect(metrics.exceededCents).toBe(0);
      expect(metrics.consumedRatio).toBe(1);
      expect(metrics.dailyAllowanceCents).toBe(0);
      expect(metrics.averageTicketCents).toBe(150000);
    });

    it('handles exact 0.1 + 0.2 boundary on day 3 of 30 using BigInt without float drift', () => {
      const calendarDay3Of30 = {
        periodType: BudgetPeriodType.CURRENT,
        dayOfMonth: 3,
        daysInMonth: 30,
        remainingDays: 28,
      };

      const atBoundary = computeBudgetMetrics({
        limitCents: 10000,
        spentEffectiveCents: 3000,
        committedPendingCents: 0,
        transactionCount: 3,
        calendar: calendarDay3Of30,
      });
      expect(atBoundary.status).toBe(BudgetPacingStatus.WARNING);
      expect(atBoundary.consumedRatio).toBe(0.3);

      const justBelowBoundary = computeBudgetMetrics({
        limitCents: 10000,
        spentEffectiveCents: 2999,
        committedPendingCents: 0,
        transactionCount: 3,
        calendar: calendarDay3Of30,
      });
      expect(justBelowBoundary.status).toBe(BudgetPacingStatus.ON_TRACK);
    });

    it.each([
      { consumed: 1500, expected: BudgetPacingStatus.ON_TRACK },
      { consumed: 2900, expected: BudgetPacingStatus.ON_TRACK },
      { consumed: 3000, expected: BudgetPacingStatus.WARNING },
      { consumed: 6000, expected: BudgetPacingStatus.WARNING },
    ])('classifies day 3 of 31 with consumed=$consumed/10000 as $expected', ({ consumed, expected }) => {
      const metrics = computeBudgetMetrics({
        limitCents: 10000,
        spentEffectiveCents: consumed,
        committedPendingCents: 0,
        transactionCount: 2,
        calendar: {
          periodType: BudgetPeriodType.CURRENT,
          dayOfMonth: 3,
          daysInMonth: 31,
          remainingDays: 29,
        },
      });

      expect(metrics.status).toBe(expected);
    });

    it.each([
      { consumed: 7999, expected: BudgetPacingStatus.ON_TRACK },
      { consumed: 8000, expected: BudgetPacingStatus.WARNING },
      { consumed: 8500, expected: BudgetPacingStatus.WARNING },
    ])('classifies day 28 of 31 with consumed=$consumed/10000 as $expected', ({ consumed, expected }) => {
      const metrics = computeBudgetMetrics({
        limitCents: 10000,
        spentEffectiveCents: consumed,
        committedPendingCents: 0,
        transactionCount: 5,
        calendar: {
          periodType: BudgetPeriodType.CURRENT,
          dayOfMonth: 28,
          daysInMonth: 31,
          remainingDays: 4,
        },
      });

      expect(metrics.status).toBe(expected);
    });

    it.each([BudgetPeriodType.PAST, BudgetPeriodType.FUTURE])(
      'ignores accelerated pace W2 in %s period and sets dailyAllowanceCents to null',
      periodType => {
        const dayOfMonth = periodType === BudgetPeriodType.PAST ? 30 : 0;
        const calendar = {
          periodType,
          dayOfMonth,
          daysInMonth: 30,
          remainingDays: 0,
        };

        const at70Percent = computeBudgetMetrics({
          limitCents: 10000,
          spentEffectiveCents: 5000,
          committedPendingCents: 2000,
          transactionCount: 4,
          calendar,
        });
        expect(at70Percent.status).toBe(BudgetPacingStatus.ON_TRACK);
        expect(at70Percent.dailyAllowanceCents).toBeNull();

        const at80Percent = computeBudgetMetrics({
          limitCents: 10000,
          spentEffectiveCents: 8000,
          committedPendingCents: 0,
          transactionCount: 4,
          calendar,
        });
        expect(at80Percent.status).toBe(BudgetPacingStatus.WARNING);
        expect(at80Percent.dailyAllowanceCents).toBeNull();

        const at100Percent = computeBudgetMetrics({
          limitCents: 10000,
          spentEffectiveCents: 10000,
          committedPendingCents: 0,
          transactionCount: 4,
          calendar,
        });
        expect(at100Percent.status).toBe(BudgetPacingStatus.LIMIT_REACHED);
        expect(at100Percent.dailyAllowanceCents).toBeNull();

        const at101Percent = computeBudgetMetrics({
          limitCents: 10000,
          spentEffectiveCents: 10100,
          committedPendingCents: 0,
          transactionCount: 4,
          calendar,
        });
        expect(at101Percent.status).toBe(BudgetPacingStatus.EXCEEDED);
        expect(at101Percent.dailyAllowanceCents).toBeNull();
      },
    );

    it('uses conservative Math.floor for dailyAllowanceCents', () => {
      const metrics = computeBudgetMetrics({
        limitCents: 2000,
        spentEffectiveCents: 1000,
        committedPendingCents: 0,
        transactionCount: 1,
        calendar: {
          periodType: BudgetPeriodType.CURRENT,
          dayOfMonth: 29,
          daysInMonth: 31,
          remainingDays: 3,
        },
      });

      expect(metrics.remainingCents).toBe(1000);
      expect(metrics.dailyAllowanceCents).toBe(333);
    });

    it('rounds averageTicketCents to nearest cent and returns 0 when transactionCount is 0', () => {
      const calendar = {
        periodType: BudgetPeriodType.CURRENT,
        dayOfMonth: 10,
        daysInMonth: 30,
        remainingDays: 21,
      };

      const roundUp = computeBudgetMetrics({
        limitCents: 50000,
        spentEffectiveCents: 15000,
        committedPendingCents: 5000,
        transactionCount: 3,
        calendar,
      });
      expect(roundUp.averageTicketCents).toBe(6667);

      const roundDown = computeBudgetMetrics({
        limitCents: 50000,
        spentEffectiveCents: 10000,
        committedPendingCents: 0,
        transactionCount: 3,
        calendar,
      });
      expect(roundDown.averageTicketCents).toBe(3333);

      const zeroTransactions = computeBudgetMetrics({
        limitCents: 50000,
        spentEffectiveCents: 0,
        committedPendingCents: 0,
        transactionCount: 0,
        calendar,
      });
      expect(zeroTransactions.averageTicketCents).toBe(0);
    });

    it('handles values near Number.MAX_SAFE_INTEGER without overflow or precision loss via BigInt', () => {
      const limitCents = 9007199254740990; // MAX_SAFE_INTEGER - 1, divisible by 10
      const exactly80Percent = 7205759403792792; // 80% exact
      const justBelow80Percent = 7205759403792791; // 1 cent below 80%

      const calendar = {
        periodType: BudgetPeriodType.PAST,
        dayOfMonth: 31,
        daysInMonth: 31,
        remainingDays: 0,
      };

      const warningResult = computeBudgetMetrics({
        limitCents,
        spentEffectiveCents: exactly80Percent,
        committedPendingCents: 0,
        transactionCount: 1,
        calendar,
      });
      expect(warningResult.status).toBe(BudgetPacingStatus.WARNING);

      const onTrackResult = computeBudgetMetrics({
        limitCents,
        spentEffectiveCents: justBelow80Percent,
        committedPendingCents: 0,
        transactionCount: 1,
        calendar,
      });
      expect(onTrackResult.status).toBe(BudgetPacingStatus.ON_TRACK);
    });

    it('rejects invalid monetary or calendar inputs', () => {
      const validCalendar = {
        periodType: BudgetPeriodType.CURRENT,
        dayOfMonth: 10,
        daysInMonth: 30,
        remainingDays: 21,
      };

      expect(() =>
        computeBudgetMetrics({
          limitCents: 0,
          spentEffectiveCents: 0,
          committedPendingCents: 0,
          transactionCount: 0,
          calendar: validCalendar,
        }),
      ).toThrow(InvalidBudgetError);

      expect(() =>
        computeBudgetMetrics({
          limitCents: 1000,
          spentEffectiveCents: -1,
          committedPendingCents: 0,
          transactionCount: 0,
          calendar: validCalendar,
        }),
      ).toThrow(InvalidBudgetError);

      expect(() =>
        computeBudgetMetrics({
          limitCents: Number.MAX_SAFE_INTEGER,
          spentEffectiveCents: Number.MAX_SAFE_INTEGER,
          committedPendingCents: 1,
          transactionCount: 1,
          calendar: validCalendar,
        }),
      ).toThrow(BudgetAmountOutOfRangeError);
    });
  });
});
