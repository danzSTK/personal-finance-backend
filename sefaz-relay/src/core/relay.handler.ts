import { randomUUID } from 'node:crypto';
import { resolveAllowlistedTarget } from './relay.allowlist';
import { getHeaderValue, verifyRelaySecret } from './relay.auth';
import {
  RELAY_ERROR_CODES,
  RELAY_FAILURE_ORIGINS,
  RELAY_LOG_EVENTS,
  RELAY_MAX_REQUEST_BYTES,
  RELAY_PROTOCOL_VERSION,
  RELAY_REQUEST_ID_HEADER,
  RELAY_SERVICE_NAME,
  RELAY_SUPPORTED_UFS,
  type RelayEnvMap,
  type RelayErrorCode,
  type RelayFailureResponse,
  type RelayHeadersMap,
  type RelayHealthResponse,
  type RelayLogEntry,
  type RelayResponse,
} from './relay.contract';
import { executeUpstreamRequest, resolveUpstreamTimeoutMs } from './relay.http';

const SAFE_REQUEST_ID_REGEX = /^[A-Za-z0-9._-]{1,128}$/;

export type RelayLogger = (serializedJsonLine: string) => void;

export interface RelayHandlerInput {
  method?: string;
  headers: RelayHeadersMap;
  rawBody: string | Buffer;
  bodyTooLarge?: boolean;
  env: RelayEnvMap;
  fetchImpl?: typeof fetch;
  logger?: RelayLogger;
}

export interface RelayHandlerResult {
  statusCode: number;
  headers: Record<string, string>;
  body: RelayResponse;
}

export interface RelayHealthHandlerResult {
  statusCode: number;
  headers: Record<string, string>;
  body: RelayHealthResponse | RelayFailureResponse;
}

function resolveRegion(env: RelayEnvMap): string {
  const region = env.VERCEL_REGION?.trim();
  return region && region.length > 0 ? region : 'local';
}

function resolveRequestId(headers: RelayHeadersMap): string {
  const incoming = getHeaderValue(headers, RELAY_REQUEST_ID_HEADER)?.trim();
  if (incoming && SAFE_REQUEST_ID_REGEX.test(incoming)) {
    return incoming;
  }

  return randomUUID();
}

function createResponseHeaders(requestId?: string): Record<string, string> {
  return {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...(requestId ? { [RELAY_REQUEST_ID_HEADER]: requestId } : {}),
  };
}

function emitLog(logger: RelayLogger | undefined, entry: RelayLogEntry): void {
  const write = logger ?? ((line: string) => console.log(line));
  write(JSON.stringify(entry));
}

function buildRelayErrorResponse(statusCode: number, errorCode: RelayErrorCode, requestId: string): RelayHandlerResult {
  return {
    statusCode,
    headers: createResponseHeaders(requestId),
    body: {
      protocolVersion: RELAY_PROTOCOL_VERSION,
      ok: false,
      failureOrigin: RELAY_FAILURE_ORIGINS.RELAY,
      errorCode,
    },
  };
}

function computeDurationMs(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt));
}

export function handleHealthRequest(env: RelayEnvMap, method = 'GET'): RelayHealthHandlerResult {
  const normalizedMethod = method.toUpperCase();
  if (normalizedMethod !== 'GET' && normalizedMethod !== 'HEAD') {
    return {
      statusCode: 405,
      headers: createResponseHeaders(),
      body: {
        protocolVersion: RELAY_PROTOCOL_VERSION,
        ok: false,
        failureOrigin: RELAY_FAILURE_ORIGINS.RELAY,
        errorCode: RELAY_ERROR_CODES.RELAY_METHOD_NOT_ALLOWED,
      },
    };
  }

  return {
    statusCode: 200,
    headers: createResponseHeaders(),
    body: {
      ok: true,
      service: RELAY_SERVICE_NAME,
      protocolVersion: RELAY_PROTOCOL_VERSION,
      region: resolveRegion(env),
      supportedUfs: [...RELAY_SUPPORTED_UFS],
    },
  };
}

export async function handleRelayRequest(input: RelayHandlerInput): Promise<RelayHandlerResult> {
  const startedAt = performance.now();
  const region = resolveRegion(input.env);
  const requestId = resolveRequestId(input.headers);
  const normalizedMethod = (input.method ?? '').toUpperCase();

  if (normalizedMethod !== 'POST') {
    const errorCode = RELAY_ERROR_CODES.RELAY_METHOD_NOT_ALLOWED;
    emitLog(input.logger, {
      event: RELAY_LOG_EVENTS.RELAY_REQUEST_REJECTED,
      requestId,
      errorCode,
      durationMs: computeDurationMs(startedAt),
      region,
    });
    return buildRelayErrorResponse(405, errorCode, requestId);
  }

  const authResult = verifyRelaySecret(input.headers, input.env);
  if (!authResult.ok) {
    emitLog(input.logger, {
      event: RELAY_LOG_EVENTS.RELAY_REQUEST_REJECTED,
      requestId,
      errorCode: authResult.errorCode,
      durationMs: computeDurationMs(startedAt),
      region,
    });
    return buildRelayErrorResponse(authResult.statusCode, authResult.errorCode, requestId);
  }

  const bodyByteLength = Buffer.isBuffer(input.rawBody)
    ? input.rawBody.byteLength
    : Buffer.byteLength(input.rawBody, 'utf8');

  if (input.bodyTooLarge || bodyByteLength > RELAY_MAX_REQUEST_BYTES) {
    const errorCode = RELAY_ERROR_CODES.RELAY_PAYLOAD_TOO_LARGE;
    emitLog(input.logger, {
      event: RELAY_LOG_EVENTS.RELAY_REQUEST_REJECTED,
      requestId,
      errorCode,
      durationMs: computeDurationMs(startedAt),
      region,
    });
    return buildRelayErrorResponse(413, errorCode, requestId);
  }

  const rawText = Buffer.isBuffer(input.rawBody) ? input.rawBody.toString('utf8') : input.rawBody;
  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawText);
  } catch {
    const errorCode = RELAY_ERROR_CODES.RELAY_INVALID_REQUEST;
    emitLog(input.logger, {
      event: RELAY_LOG_EVENTS.RELAY_REQUEST_REJECTED,
      requestId,
      errorCode,
      durationMs: computeDurationMs(startedAt),
      region,
    });
    return buildRelayErrorResponse(400, errorCode, requestId);
  }

  const allowlistResult = resolveAllowlistedTarget(parsedBody);
  if (!allowlistResult.ok) {
    emitLog(input.logger, {
      event: RELAY_LOG_EVENTS.RELAY_REQUEST_REJECTED,
      requestId,
      errorCode: allowlistResult.errorCode,
      durationMs: computeDurationMs(startedAt),
      region,
    });
    return buildRelayErrorResponse(400, allowlistResult.errorCode, requestId);
  }

  const upstreamTimeoutMs = resolveUpstreamTimeoutMs(input.env);
  const upstreamResult = await executeUpstreamRequest(allowlistResult.target, {
    timeoutMs: upstreamTimeoutMs,
    fetchImpl: input.fetchImpl,
  });
  const durationMs = computeDurationMs(startedAt);

  if (!upstreamResult.ok) {
    emitLog(input.logger, {
      event: RELAY_LOG_EVENTS.RELAY_UPSTREAM_FAILED,
      requestId,
      uf: allowlistResult.uf,
      operation: allowlistResult.operation,
      errorCode: upstreamResult.errorCode,
      durationMs,
      region,
    });

    return {
      statusCode: 200,
      headers: createResponseHeaders(requestId),
      body: {
        protocolVersion: RELAY_PROTOCOL_VERSION,
        ok: false,
        failureOrigin: RELAY_FAILURE_ORIGINS.SEFAZ,
        errorCode: upstreamResult.errorCode,
        durationMs,
        region,
      },
    };
  }

  emitLog(input.logger, {
    event: RELAY_LOG_EVENTS.RELAY_REQUEST_COMPLETED,
    requestId,
    uf: allowlistResult.uf,
    operation: allowlistResult.operation,
    upstreamStatus: upstreamResult.upstreamStatus,
    durationMs,
    region,
  });

  return {
    statusCode: 200,
    headers: createResponseHeaders(requestId),
    body: {
      protocolVersion: RELAY_PROTOCOL_VERSION,
      ok: true,
      upstreamStatus: upstreamResult.upstreamStatus,
      upstreamContentType: upstreamResult.upstreamContentType,
      body: upstreamResult.body,
      durationMs,
      region,
    },
  };
}
