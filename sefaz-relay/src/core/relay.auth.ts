import { createHash, timingSafeEqual } from 'node:crypto';
import {
  RELAY_ERROR_CODES,
  RELAY_MIN_SECRET_LENGTH,
  RELAY_SECRET_ENV_VAR,
  RELAY_SECRET_HEADER,
  type RelayEnvMap,
  type RelayHeadersMap,
} from './relay.contract';

export type RelayAuthResult =
  | { ok: true }
  | { ok: false; statusCode: 500; errorCode: typeof RELAY_ERROR_CODES.RELAY_NOT_CONFIGURED }
  | { ok: false; statusCode: 401; errorCode: typeof RELAY_ERROR_CODES.RELAY_UNAUTHORIZED };

export function getHeaderValue(headers: RelayHeadersMap, headerName: string): string | undefined {
  const target = headerName.toLowerCase();

  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== target) {
      continue;
    }

    if (typeof value === 'string') {
      return value;
    }

    if (Array.isArray(value) && value.length === 1 && typeof value[0] === 'string') {
      return value[0];
    }

    return undefined;
  }

  return undefined;
}

function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

export function verifyRelaySecret(headers: RelayHeadersMap, env: RelayEnvMap): RelayAuthResult {
  const configuredSecret = env[RELAY_SECRET_ENV_VAR];

  if (typeof configuredSecret !== 'string' || configuredSecret.trim().length < RELAY_MIN_SECRET_LENGTH) {
    return {
      ok: false,
      statusCode: 500,
      errorCode: RELAY_ERROR_CODES.RELAY_NOT_CONFIGURED,
    };
  }

  const providedSecret = getHeaderValue(headers, RELAY_SECRET_HEADER);
  if (typeof providedSecret !== 'string' || providedSecret.length === 0) {
    return {
      ok: false,
      statusCode: 401,
      errorCode: RELAY_ERROR_CODES.RELAY_UNAUTHORIZED,
    };
  }

  const expectedHash = sha256Digest(configuredSecret);
  const providedHash = sha256Digest(providedSecret);

  if (!timingSafeEqual(expectedHash, providedHash)) {
    return {
      ok: false,
      statusCode: 401,
      errorCode: RELAY_ERROR_CODES.RELAY_UNAUTHORIZED,
    };
  }

  return { ok: true };
}
