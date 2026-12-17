import { toSafeCents } from '@/common/utils/safe-cents.util';
import { AggregateAmountOutOfRangeError } from '@/shared/application';

describe('toSafeCents', () => {
  it('converts safe integer strings and numbers', () => {
    expect(toSafeCents('0')).toBe(0);
    expect(toSafeCents('-42')).toBe(-42);
    expect(toSafeCents(String(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER);
    expect(toSafeCents(String(Number.MIN_SAFE_INTEGER))).toBe(Number.MIN_SAFE_INTEGER);
    expect(toSafeCents(7)).toBe(7);
  });

  it.each(['9007199254740992', '-9007199254740992', '9007199254740993', '90071992547409930000000'])(
    'throws the typed aggregate overflow error for integer string %s',
    value => {
      expect(() => toSafeCents(value)).toThrow(AggregateAmountOutOfRangeError);
    },
  );

  it('throws the typed aggregate overflow error for unsafe integer numbers', () => {
    expect(() => toSafeCents(Number.MAX_SAFE_INTEGER + 1)).toThrow(AggregateAmountOutOfRangeError);
  });

  it.each(['', '  ', 'abc', '1.5', '12.00'])('keeps a generic error for invalid string %j', value => {
    expect(() => toSafeCents(value)).toThrow(Error);
    expect(() => toSafeCents(value)).not.toThrow(AggregateAmountOutOfRangeError);
  });

  it.each([1.5, Number.NaN, null, undefined])('keeps a generic error for invalid value %j', value => {
    expect(() => toSafeCents(value)).not.toThrow(AggregateAmountOutOfRangeError);
    expect(() => toSafeCents(value)).toThrow(Error);
  });
});
