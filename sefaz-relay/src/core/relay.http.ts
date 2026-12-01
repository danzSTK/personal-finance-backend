import type { AllowlistedUpstreamTarget } from './relay.allowlist';
import {
  RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS,
  RELAY_MAX_RESPONSE_BYTES,
  RELAY_MAX_UPSTREAM_TIMEOUT_MS,
  RELAY_MIN_UPSTREAM_TIMEOUT_MS,
  RELAY_UPSTREAM_ERROR_CODES,
  RELAY_UPSTREAM_TIMEOUT_ENV_VAR,
  type RelayEnvMap,
  type RelayUpstreamErrorCode,
} from './relay.contract';

export type UpstreamFetchResult =
  | {
      ok: true;
      upstreamStatus: number;
      upstreamContentType: string | null;
      body: string;
    }
  | {
      ok: false;
      errorCode: RelayUpstreamErrorCode;
    };

export interface ExecuteUpstreamOptions {
  timeoutMs: number;
  maxResponseBytes?: number;
  fetchImpl?: typeof fetch;
}

class UpstreamResponseTooLargeError extends Error {
  constructor() {
    super('Upstream response exceeded maximum allowed byte size.');
    this.name = 'UpstreamResponseTooLargeError';
  }
}

export function resolveUpstreamTimeoutMs(env: RelayEnvMap): number {
  const rawTimeout = env[RELAY_UPSTREAM_TIMEOUT_ENV_VAR];
  if (typeof rawTimeout !== 'string' || rawTimeout.trim().length === 0) {
    return RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS;
  }

  const parsed = Number(rawTimeout);
  if (!Number.isFinite(parsed)) {
    return RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS;
  }

  return Math.min(RELAY_MAX_UPSTREAM_TIMEOUT_MS, Math.max(RELAY_MIN_UPSTREAM_TIMEOUT_MS, Math.trunc(parsed)));
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

async function cancelBodyQuietly(response: Response): Promise<void> {
  if (response.body && typeof response.body.cancel === 'function') {
    await response.body.cancel().catch(() => undefined);
  }
}

function assertContentLengthWithinLimit(response: Response, maxBytes: number, controller: AbortController): void {
  const contentLengthRaw = response.headers.get('content-length');
  if (!contentLengthRaw) {
    return;
  }

  const contentLength = Number(contentLengthRaw);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    controller.abort();
    throw new UpstreamResponseTooLargeError();
  }
}

async function readResponseTextWithLimit(
  response: Response,
  maxBytes: number,
  controller: AbortController,
): Promise<string> {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      controller.abort();
      throw new UpstreamResponseTooLargeError();
    }

    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let totalBytes = 0;
  const chunks: string[] = [];

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          controller.abort();
          throw new UpstreamResponseTooLargeError();
        }

        chunks.push(decoder.decode(value, { stream: true }));
      }
    }

    chunks.push(decoder.decode());
    return chunks.join('');
  } finally {
    reader.releaseLock();
  }
}

export async function executeUpstreamRequest(
  target: AllowlistedUpstreamTarget,
  options: ExecuteUpstreamOptions,
): Promise<UpstreamFetchResult> {
  const maxBytes = options.maxResponseBytes ?? RELAY_MAX_RESPONSE_BYTES;
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  let timedOut = false;

  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs);

  try {
    const response = await fetchFn(target.url, {
      method: target.method,
      headers: target.headers,
      ...(target.body !== undefined ? { body: target.body } : {}),
      signal: controller.signal,
      redirect: 'error',
    });

    try {
      assertContentLengthWithinLimit(response, maxBytes, controller);
    } catch (error) {
      await cancelBodyQuietly(response);
      throw error;
    }

    const body = await readResponseTextWithLimit(response, maxBytes, controller);

    return {
      ok: true,
      upstreamStatus: response.status,
      upstreamContentType: response.headers.get('content-type'),
      body,
    };
  } catch (error: unknown) {
    if (error instanceof UpstreamResponseTooLargeError) {
      return {
        ok: false,
        errorCode: RELAY_UPSTREAM_ERROR_CODES.UPSTREAM_RESPONSE_TOO_LARGE,
      };
    }

    if (timedOut || isAbortError(error)) {
      return {
        ok: false,
        errorCode: RELAY_UPSTREAM_ERROR_CODES.UPSTREAM_TIMEOUT,
      };
    }

    return {
      ok: false,
      errorCode: RELAY_UPSTREAM_ERROR_CODES.UPSTREAM_NETWORK_ERROR,
    };
  } finally {
    clearTimeout(timeoutHandle);
  }
}
