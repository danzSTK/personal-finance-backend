import { BudgetAmountOutOfRangeError, InvalidBudgetError } from '@/modules/budgets/domain/errors';
import {
  assertSafeCentsInteger,
  bigIntToSafeCents,
  MAX_SAFE_CENTS_BIGINT,
  MIN_SAFE_CENTS_BIGINT,
  safeAddCents,
  safeSubtractCents,
  safeSumCents,
} from '@/modules/budgets/domain/services/safe-cents-arithmetic';

describe('safe-cents-arithmetic', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('constants', () => {
    it('exposes BigInt safe integer bounds matching Number safe integer limits', () => {
      expect(MAX_SAFE_CENTS_BIGINT).toBe(BigInt(Number.MAX_SAFE_INTEGER));
      expect(MIN_SAFE_CENTS_BIGINT).toBe(BigInt(Number.MIN_SAFE_INTEGER));
    });
  });

  describe('assertSafeCentsInteger', () => {
    it('accepts safe integer boundaries and zero', () => {
      expect(assertSafeCentsInteger(0, 'field')).toBe(0);
      expect(assertSafeCentsInteger(Number.MAX_SAFE_INTEGER, 'field')).toBe(Number.MAX_SAFE_INTEGER);
      expect(assertSafeCentsInteger(Number.MIN_SAFE_INTEGER, 'field')).toBe(Number.MIN_SAFE_INTEGER);
    });

    it.each([NaN, Infinity, -Infinity, 10.5, Number.MAX_SAFE_INTEGER + 1, Number.MAX_SAFE_INTEGER + 2])(
      'rejects non-safe input %p with InvalidBudgetError',
      unsafeValue => {
        expect(() => assertSafeCentsInteger(unsafeValue, 'testField')).toThrow(InvalidBudgetError);
        expect(() => assertSafeCentsInteger(unsafeValue, 'testField')).toThrow('testField must be a safe integer.');
      },
    );
  });

  describe('bigIntToSafeCents', () => {
    it('converts BigInt values within safe integer bounds', () => {
      expect(bigIntToSafeCents(0n, 'field')).toBe(0);
      expect(bigIntToSafeCents(MAX_SAFE_CENTS_BIGINT, 'field')).toBe(Number.MAX_SAFE_INTEGER);
      expect(bigIntToSafeCents(MIN_SAFE_CENTS_BIGINT, 'field')).toBe(Number.MIN_SAFE_INTEGER);
    });

    it('throws BudgetAmountOutOfRangeError on overflow or underflow', () => {
      expect(() => bigIntToSafeCents(MAX_SAFE_CENTS_BIGINT + 1n, 'totalField')).toThrow(BudgetAmountOutOfRangeError);
      expect(() => bigIntToSafeCents(MAX_SAFE_CENTS_BIGINT + 1n, 'totalField')).toThrow(
        'totalField exceeded safe integer range.',
      );
      expect(() => bigIntToSafeCents(MIN_SAFE_CENTS_BIGINT - 1n, 'totalField')).toThrow(BudgetAmountOutOfRangeError);
      expect(() => bigIntToSafeCents(MIN_SAFE_CENTS_BIGINT - 1n, 'totalField')).toThrow(
        'totalField exceeded safe integer range.',
      );
    });
  });

  describe('safeAddCents and safeSubtractCents', () => {
    it('performs exact addition and subtraction at safe integer boundaries', () => {
      expect(safeAddCents(Number.MAX_SAFE_INTEGER - 1, 1, 'sumField')).toBe(Number.MAX_SAFE_INTEGER);
      expect(safeAddCents(Number.MIN_SAFE_INTEGER + 1, -1, 'sumField')).toBe(Number.MIN_SAFE_INTEGER);
      expect(safeSubtractCents(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 'diffField')).toBe(0);
      expect(safeSubtractCents(Number.MIN_SAFE_INTEGER + 1, 1, 'diffField')).toBe(Number.MIN_SAFE_INTEGER);
      expect(safeSubtractCents(Number.MAX_SAFE_INTEGER - 1, -1, 'diffField')).toBe(Number.MAX_SAFE_INTEGER);
    });

    it('throws BudgetAmountOutOfRangeError on overflow and underflow', () => {
      expect(() => safeAddCents(Number.MAX_SAFE_INTEGER, 1, 'sumField')).toThrow(BudgetAmountOutOfRangeError);
      expect(() => safeAddCents(Number.MIN_SAFE_INTEGER, -1, 'sumField')).toThrow(BudgetAmountOutOfRangeError);
      expect(() => safeSubtractCents(Number.MIN_SAFE_INTEGER, 1, 'diffField')).toThrow(BudgetAmountOutOfRangeError);
      expect(() => safeSubtractCents(Number.MAX_SAFE_INTEGER, -1, 'diffField')).toThrow(BudgetAmountOutOfRangeError);
    });

    it('throws InvalidBudgetError when any operand is not a safe integer', () => {
      expect(() => safeAddCents(10.5, 1, 'sumField')).toThrow(InvalidBudgetError);
      expect(() => safeAddCents(1, Number.POSITIVE_INFINITY, 'sumField')).toThrow(InvalidBudgetError);
      expect(() => safeSubtractCents(Number.NaN, 1, 'diffField')).toThrow(InvalidBudgetError);
      expect(() => safeSubtractCents(1, Number.MAX_SAFE_INTEGER + 2, 'diffField')).toThrow(InvalidBudgetError);
    });
  });

  describe('safeSumCents', () => {
    it('returns 0 for empty arrays and sums exact values without intermediate precision loss', () => {
      expect(safeSumCents([], 'emptySum')).toBe(0);
      expect(safeSumCents([Number.MAX_SAFE_INTEGER, 5, -5], 'exactSum')).toBe(Number.MAX_SAFE_INTEGER);
      expect(safeSumCents([Number.MIN_SAFE_INTEGER, -5, 5], 'exactSum')).toBe(Number.MIN_SAFE_INTEGER);
    });

    it('throws BudgetAmountOutOfRangeError when total exceeds range and InvalidBudgetError when any entry is unsafe', () => {
      expect(() => safeSumCents([Number.MAX_SAFE_INTEGER, 1], 'totalBudgetedCents')).toThrow(
        BudgetAmountOutOfRangeError,
      );
      expect(() => safeSumCents([Number.MIN_SAFE_INTEGER, -1], 'totalBudgetedCents')).toThrow(
        BudgetAmountOutOfRangeError,
      );
      expect(() => safeSumCents([100, 10.5], 'totalBudgetedCents')).toThrow(InvalidBudgetError);
      expect(() => safeSumCents([100, Number.MAX_SAFE_INTEGER + 2], 'totalBudgetedCents')).toThrow(InvalidBudgetError);
    });
  });
});
