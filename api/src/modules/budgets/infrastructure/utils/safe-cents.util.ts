export function toSafeCents(value: string | number | null | undefined, fieldName = 'cents'): number {
  if (typeof value === 'string') {
    if (value.trim() === '') {
      throw new Error(`${fieldName} cannot be an empty string.`);
    }

    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed)) {
      throw new Error(`${fieldName} exceeded safe integer range or is invalid.`);
    }

    return parsed;
  }

  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new Error(`${fieldName} exceeded safe integer range or is invalid.`);
    }

    return value;
  }

  throw new Error(`${fieldName} must be a numeric string or safe integer.`);
}
