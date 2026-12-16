import { AggregateAmountOutOfRangeError } from '@/shared/application/errors/aggregate-amount-out-of-range.error';

const INTEGER_LITERAL_REGEX = /^-?\d+$/;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

/**
 * Converte um valor monetário (centavos) vindo do banco para `number` seguro.
 * Inteiro válido fora da faixa segura é estouro de agregação (`AggregateAmountOutOfRangeError`, 422);
 * valor ausente, vazio ou não inteiro é dado corrompido e permanece `Error` genérico.
 */
export function toSafeCents(value: string | number | null | undefined, fieldName = 'cents'): number {
  if (typeof value === 'string') {
    const trimmed = value.trim();

    if (trimmed === '') {
      throw new Error(`${fieldName} cannot be an empty string.`);
    }

    if (!INTEGER_LITERAL_REGEX.test(trimmed)) {
      throw new Error(`${fieldName} is not an integer.`);
    }

    const parsed = BigInt(trimmed);
    if (parsed > MAX_SAFE_BIGINT || parsed < MIN_SAFE_BIGINT) {
      throw new AggregateAmountOutOfRangeError();
    }

    return Number(parsed);
  }

  if (typeof value === 'number') {
    if (!Number.isInteger(value)) {
      throw new Error(`${fieldName} is not an integer.`);
    }

    if (!Number.isSafeInteger(value)) {
      throw new AggregateAmountOutOfRangeError();
    }

    return value;
  }

  throw new Error(`${fieldName} must be a numeric string or safe integer.`);
}
