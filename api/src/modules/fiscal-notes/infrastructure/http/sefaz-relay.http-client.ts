import fiscalNotesConfig, { type FiscalNotesConfig } from '@/config/fiscal-notes.config';
import {
  FiscalNoteResponseTooLargeError,
  SefazRelayMisconfiguredError,
  SefazTemporarilyUnavailableError,
  SefazTimeoutError,
} from '@/modules/fiscal-notes/application/errors';
import {
  FiscalNoteFailureOrigins,
  type FiscalNoteQueryChannels,
  FiscalNoteSupportedUfs,
  SEFAZ_RELAY_ENDPOINT_PATH,
  SEFAZ_RELAY_ENVELOPE_OVERHEAD_BYTES,
  SEFAZ_RELAY_PROTOCOL_VERSION,
  SEFAZ_RELAY_SECRET_HEADER,
  SefazRelayErrorCodes,
  type SefazRelayOperations,
} from '@/modules/fiscal-notes/domain/constants/fiscal-notes.constants';
import {
  assertContentLengthWithinLimit,
  cancelBodyQuietly,
  isAbortError,
  readResponseTextWithLimit,
  validateHttpBaseUrl,
} from '@/modules/fiscal-notes/infrastructure/http/http-client.utils';
import { getObservabilityContext, REQUEST_ID_HEADER } from '@/shared/observability';
import { Inject, Injectable } from '@nestjs/common';

export type SefazRelayRequest =
  | {
      protocolVersion: typeof SEFAZ_RELAY_PROTOCOL_VERSION;
      uf: typeof FiscalNoteSupportedUfs.CE;
      operation: typeof FiscalNoteQueryChannels.QRCODE_V2 | typeof FiscalNoteQueryChannels.QRCODE_V3;
      payload: Record<string, unknown>;
    }
  | {
      protocolVersion: typeof SEFAZ_RELAY_PROTOCOL_VERSION;
      uf: typeof FiscalNoteSupportedUfs.PI;
      operation: typeof SefazRelayOperations.KEY_LOOKUP;
      payload: { accessKey: string };
    };

export interface SefazRelayUpstreamResponse {
  status: number;
  contentType: string | null;
  body: string;
}

const HEADER_CONTENT_TYPE = 'Content-Type';
const HEADER_ACCEPT = 'Accept';
const APPLICATION_JSON = 'application/json';
const INVALID_RELAY_RESPONSE_MESSAGE = 'Invalid response received from SEFAZ BR relay.';

@Injectable()
export class SefazRelayHttpClient {
  private readonly relayBaseUrl: string | null;

  constructor(
    @Inject(fiscalNotesConfig.KEY)
    private readonly config: FiscalNotesConfig,
  ) {
    this.relayBaseUrl = config.relay.url ? validateHttpBaseUrl(config.relay.url, 'SEFAZ BR relay') : null;
  }

  isEnabled(): boolean {
    return this.relayBaseUrl !== null && this.config.relay.secret !== null;
  }

  async execute(request: SefazRelayRequest): Promise<SefazRelayUpstreamResponse> {
    if (!this.relayBaseUrl || !this.config.relay.secret) {
      throw new SefazRelayMisconfiguredError(0);
    }

    const url = `${this.relayBaseUrl}${SEFAZ_RELAY_ENDPOINT_PATH}`;
    const timeoutMs = this.config.http.timeoutMs + this.config.relay.timeoutOverheadMs;
    const maxEnvelopeBytes = this.config.http.maxResponseBytes + SEFAZ_RELAY_ENVELOPE_OVERHEAD_BYTES;
    const requestId = getObservabilityContext()?.requestId;

    const controller = new AbortController();
    let timedOut = false;

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          [HEADER_CONTENT_TYPE]: APPLICATION_JSON,
          [HEADER_ACCEPT]: APPLICATION_JSON,
          [SEFAZ_RELAY_SECRET_HEADER]: this.config.relay.secret,
          ...(requestId ? { [REQUEST_ID_HEADER]: requestId } : {}),
        },
        body: JSON.stringify(request),
        signal: controller.signal,
        redirect: 'error',
      });

      if (response.status === 400 || response.status === 401) {
        await cancelBodyQuietly(response);
        throw new SefazRelayMisconfiguredError(response.status);
      }

      if (response.status !== 200) {
        await cancelBodyQuietly(response);
        throw new SefazTemporarilyUnavailableError(
          undefined,
          undefined,
          response.status,
          FiscalNoteFailureOrigins.RELAY,
        );
      }

      assertContentLengthWithinLimit(response, controller, maxEnvelopeBytes);
      const rawText = await readResponseTextWithLimit(response, controller, maxEnvelopeBytes);

      return this.parseEnvelope(rawText);
    } catch (error: unknown) {
      if (
        error instanceof SefazRelayMisconfiguredError ||
        error instanceof SefazTemporarilyUnavailableError ||
        error instanceof SefazTimeoutError ||
        error instanceof FiscalNoteResponseTooLargeError
      ) {
        throw error;
      }

      if (timedOut || isAbortError(error)) {
        throw new SefazTimeoutError(undefined, FiscalNoteFailureOrigins.RELAY);
      }

      throw new SefazTemporarilyUnavailableError(undefined, undefined, undefined, FiscalNoteFailureOrigins.RELAY);
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  private parseEnvelope(rawText: string): SefazRelayUpstreamResponse {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new SefazTemporarilyUnavailableError(
        undefined,
        INVALID_RELAY_RESPONSE_MESSAGE,
        undefined,
        FiscalNoteFailureOrigins.RELAY,
      );
    }

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new SefazTemporarilyUnavailableError(
        undefined,
        INVALID_RELAY_RESPONSE_MESSAGE,
        undefined,
        FiscalNoteFailureOrigins.RELAY,
      );
    }

    const record = parsed as Record<string, unknown>;

    if (record.ok === false) {
      return this.throwMappedEnvelopeFailure(record);
    }

    if (record.ok !== true) {
      throw new SefazTemporarilyUnavailableError(
        undefined,
        INVALID_RELAY_RESPONSE_MESSAGE,
        undefined,
        FiscalNoteFailureOrigins.RELAY,
      );
    }

    const upstreamStatus = record.upstreamStatus;
    const body = record.body;
    const upstreamContentType = record.upstreamContentType;

    if (typeof upstreamStatus !== 'number' || !Number.isInteger(upstreamStatus) || typeof body !== 'string') {
      throw new SefazTemporarilyUnavailableError(
        undefined,
        INVALID_RELAY_RESPONSE_MESSAGE,
        undefined,
        FiscalNoteFailureOrigins.RELAY,
      );
    }

    if (Buffer.byteLength(body, 'utf8') > this.config.http.maxResponseBytes) {
      throw new FiscalNoteResponseTooLargeError();
    }

    return {
      status: upstreamStatus,
      contentType: typeof upstreamContentType === 'string' ? upstreamContentType : null,
      body,
    };
  }

  private throwMappedEnvelopeFailure(record: Record<string, unknown>): never {
    const errorCode = typeof record.errorCode === 'string' ? record.errorCode : undefined;
    const failureOrigin = typeof record.failureOrigin === 'string' ? record.failureOrigin : undefined;

    if (failureOrigin === FiscalNoteFailureOrigins.RELAY) {
      throw new SefazTemporarilyUnavailableError(undefined, undefined, undefined, FiscalNoteFailureOrigins.RELAY);
    }

    switch (errorCode) {
      case SefazRelayErrorCodes.UPSTREAM_TIMEOUT:
        throw new SefazTimeoutError(undefined, FiscalNoteFailureOrigins.SEFAZ);
      case SefazRelayErrorCodes.UPSTREAM_RESPONSE_TOO_LARGE:
        throw new FiscalNoteResponseTooLargeError();
      case SefazRelayErrorCodes.UPSTREAM_NETWORK_ERROR:
        throw new SefazTemporarilyUnavailableError(undefined, undefined, undefined, FiscalNoteFailureOrigins.SEFAZ);
      default:
        throw new SefazTemporarilyUnavailableError(
          undefined,
          undefined,
          undefined,
          failureOrigin === FiscalNoteFailureOrigins.SEFAZ
            ? FiscalNoteFailureOrigins.SEFAZ
            : FiscalNoteFailureOrigins.RELAY,
        );
    }
  }
}
