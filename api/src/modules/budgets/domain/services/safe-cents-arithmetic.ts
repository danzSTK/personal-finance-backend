import { BudgetAmountOutOfRangeError, InvalidBudgetError } from '@/modules/budgets/domain/errors';

export const MAX_SAFE_CENTS_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
export const MIN_SAFE_CENTS_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

/**
 * Validates that a numeric cents or counter value is a JS safe integer.
 */
export function assertSafeCentsInteger(value: number, fieldName: string): number {
  if (!Number.isSafeInteger(value)) {
    throw new InvalidBudgetError(`${fieldName} must be a safe integer.`);
  }

  return value;
}

/**
 * Converts a BigInt cents value back to a JS safe integer, throwing `BudgetAmountOutOfRangeError` if it exceeds bounds.
 */
export function bigIntToSafeCents(value: bigint, fieldName: string): number {
  if (value < MIN_SAFE_CENTS_BIGINT || value > MAX_SAFE_CENTS_BIGINT) {
    throw new BudgetAmountOutOfRangeError(`${fieldName} exceeded safe integer range.`);
  }

  return Number(value);
}

/**
 * Adds two integer cent values via BigInt and enforces safe integer bounds on inputs and result.
 */
export function safeAddCents(left: number, right: number, fieldName: string): number {
  const safeLeft = BigInt(assertSafeCentsInteger(left, fieldName));
  const safeRight = BigInt(assertSafeCentsInteger(right, fieldName));

  return bigIntToSafeCents(safeLeft + safeRight, fieldName);
}

/**
 * Subtracts two integer cent values via BigInt and enforces safe integer bounds on inputs and result.
 */
export function safeSubtractCents(left: number, right: number, fieldName: string): number {
  const safeLeft = BigInt(assertSafeCentsInteger(left, fieldName));
  const safeRight = BigInt(assertSafeCentsInteger(right, fieldName));

  return bigIntToSafeCents(safeLeft - safeRight, fieldName);
}

/**
 * Sums a list of integer cent values via BigInt without intermediate float rounding.
 */
export function safeSumCents(values: readonly number[], fieldName: string): number {
  let total = 0n;

  for (const value of values) {
    total += BigInt(assertSafeCentsInteger(value, fieldName));
  }

  return bigIntToSafeCents(total, fieldName);
}
