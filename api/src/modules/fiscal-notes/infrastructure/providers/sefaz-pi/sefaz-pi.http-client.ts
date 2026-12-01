import fiscalNotesConfig, { type FiscalNotesConfig } from '@/config/fiscal-notes.config';
import {
  FiscalNoteParseFailedError,
  FiscalNoteResponseTooLargeError,
  FiscalNoteSefazNotFoundError,
  SefazRelayMisconfiguredError,
  SefazTemporarilyUnavailableError,
  SefazTimeoutError,
} from '@/modules/fiscal-notes/application/errors';
import {
  FiscalNoteFailureOrigins,
  FiscalNoteSupportedUfs,
  SEFAZ_PI_ACCEPT_HEADER,
  SEFAZ_PI_ACCEPT_LANGUAGE_HEADER,
  SEFAZ_PI_CONSULTA_PATH,
  SEFAZ_PI_MAX_RETRY_ATTEMPTS,
  SEFAZ_PI_RETRYABLE_STATUS_CODES,
  SEFAZ_PI_USER_AGENT,
  SEFAZ_RELAY_PROTOCOL_VERSION,
  SefazRelayOperations,
} from '@/modules/fiscal-notes/domain/constants/fiscal-notes.constants';
import { FiscalNoteInput } from '@/modules/fiscal-notes/domain/value-objects/fiscal-note-input.vo';
import {
  assertContentLengthWithinLimit,
  cancelBodyQuietly,
  delayMs,
  isAbortError,
  isNetworkError,
  readResponseTextWithLimit,
  validateHttpBaseUrl,
} from '@/modules/fiscal-notes/infrastructure/http/http-client.utils';
import { SefazRelayHttpClient } from '@/modules/fiscal-notes/infrastructure/http/sefaz-relay.http-client';
import { Inject, Injectable, Optional } from '@nestjs/common';

export interface SefazPiEvento {
  cStat?: string | number;
  tpEvento?: string | number;
  xEvento?: string;
  descricao?: string;
  [key: string]: unknown;
}

export interface SefazPiApiResponse {
  chaveNfe: string;
  abaNfeHtml: string;
  abaEmitenteHtml: string;
  abaProdutosServicosHtml: string;
  abaTotaisHtml: string;
  abaCobrancaHtml: string;
  cancelado: boolean;
  numero?: string | number | null;
  versao?: string | null;
  eventos?: SefazPiEvento[] | null;
}

const HEADER_ACCEPT = 'Accept';
const HEADER_ACCEPT_LANGUAGE = 'Accept-Language';
const HEADER_USER_AGENT = 'User-Agent';
const HTTP_STATUS_NOT_FOUND = 404;

@Injectable()
export class SefazPiHttpClient {
  private readonly baseUrl: string;

  constructor(
    @Inject(fiscalNotesConfig.KEY)
    private readonly config: FiscalNotesConfig,
    @Optional()
    private readonly relayClient?: SefazRelayHttpClient,
  ) {
    this.baseUrl = validateHttpBaseUrl(config.sefazPi.baseUrl, 'SEFAZ-PI');
  }

  async queryFiscalNote(input: FiscalNoteInput): Promise<SefazPiApiResponse> {
    const url = `${this.baseUrl}${SEFAZ_PI_CONSULTA_PATH}?chave=${encodeURIComponent(input.accessKey)}&data=&total=`;

    for (let attempt = 0; attempt <= SEFAZ_PI_MAX_RETRY_ATTEMPTS; attempt += 1) {
      const hasRetryRemaining = attempt < SEFAZ_PI_MAX_RETRY_ATTEMPTS;

      try {
        return await this.executeAttempt(url, input.accessKey);
      } catch (error: unknown) {
        if (
          error instanceof SefazRelayMisconfiguredError ||
          error instanceof FiscalNoteResponseTooLargeError ||
          error instanceof FiscalNoteParseFailedError ||
          error instanceof FiscalNoteSefazNotFoundError
        ) {
          throw error;
        }

        if (error instanceof SefazTimeoutError || error instanceof SefazTemporarilyUnavailableError) {
          if (hasRetryRemaining) {
            await delayMs(this.config.http.retryBackoffMs);
            continue;
          }

          throw error;
        }

        if (error instanceof RetryableStatusError) {
          if (hasRetryRemaining) {
            await delayMs(this.config.http.retryBackoffMs);
            continue;
          }

          throw new SefazTemporarilyUnavailableError(
            undefined,
            undefined,
            error.status,
            FiscalNoteFailureOrigins.SEFAZ,
          );
        }

        if (error instanceof NonRetryableStatusError) {
          throw new SefazTemporarilyUnavailableError(
            undefined,
            undefined,
            error.status,
            FiscalNoteFailureOrigins.SEFAZ,
          );
        }

        if (isNetworkError(error)) {
          if (hasRetryRemaining) {
            await delayMs(this.config.http.retryBackoffMs);
            continue;
          }

          throw new SefazTemporarilyUnavailableError(undefined, undefined, undefined, FiscalNoteFailureOrigins.SEFAZ);
        }

        throw new SefazTemporarilyUnavailableError(undefined, undefined, undefined, FiscalNoteFailureOrigins.SEFAZ);
      }
    }

    throw new SefazTemporarilyUnavailableError(undefined, undefined, undefined, FiscalNoteFailureOrigins.SEFAZ);
  }

  private async executeAttempt(url: string, accessKey: string): Promise<SefazPiApiResponse> {
    if (this.relayClient?.isEnabled()) {
      const upstream = await this.relayClient.execute({
        protocolVersion: SEFAZ_RELAY_PROTOCOL_VERSION,
        uf: FiscalNoteSupportedUfs.PI,
        operation: SefazRelayOperations.KEY_LOOKUP,
        payload: { accessKey },
      });

      if (upstream.status === HTTP_STATUS_NOT_FOUND) {
        throw new FiscalNoteSefazNotFoundError();
      }

      if (upstream.status < 200 || upstream.status >= 300) {
        this.throwForNonOkStatus(upstream.status);
      }

      return this.parseApiResponse(upstream.body);
    }

    const controller = new AbortController();
    let timedOut = false;

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.config.http.timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          [HEADER_ACCEPT]: SEFAZ_PI_ACCEPT_HEADER,
          [HEADER_ACCEPT_LANGUAGE]: SEFAZ_PI_ACCEPT_LANGUAGE_HEADER,
          [HEADER_USER_AGENT]: SEFAZ_PI_USER_AGENT,
        },
        signal: controller.signal,
        redirect: 'error',
      });

      if (response.status === HTTP_STATUS_NOT_FOUND) {
        await cancelBodyQuietly(response);
        throw new FiscalNoteSefazNotFoundError();
      }

      assertContentLengthWithinLimit(response, controller, this.config.http.maxResponseBytes);

      if (!response.ok) {
        await cancelBodyQuietly(response);
        this.throwForNonOkStatus(response.status);
      }

      const rawText = await readResponseTextWithLimit(response, controller, this.config.http.maxResponseBytes);
      return this.parseApiResponse(rawText);
    } catch (error: unknown) {
      if (
        error instanceof FiscalNoteResponseTooLargeError ||
        error instanceof FiscalNoteParseFailedError ||
        error instanceof FiscalNoteSefazNotFoundError ||
        error instanceof RetryableStatusError ||
        error instanceof NonRetryableStatusError
      ) {
        throw error;
      }

      if (timedOut || isAbortError(error)) {
        throw new SefazTimeoutError(undefined, FiscalNoteFailureOrigins.SEFAZ);
      }

      throw error;
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  private throwForNonOkStatus(status: number): never {
    if (SEFAZ_PI_RETRYABLE_STATUS_CODES.includes(status)) {
      throw new RetryableStatusError(status);
    }

    throw new NonRetryableStatusError(status);
  }

  private parseApiResponse(rawText: string): SefazPiApiResponse {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new FiscalNoteParseFailedError('Invalid JSON response received from SEFAZ-PI.');
    }

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new FiscalNoteParseFailedError('Unexpected JSON shape received from SEFAZ-PI.');
    }

    const record = parsed as Record<string, unknown>;
    const chaveNfe = this.requireNonEmptyString(record.chaveNfe, 'chaveNfe');
    const abaNfeHtml = this.requireNonEmptyString(record.abaNfeHtml, 'abaNfeHtml');
    const abaEmitenteHtml = this.requireNonEmptyString(record.abaEmitenteHtml, 'abaEmitenteHtml');
    const abaProdutosServicosHtml = this.requireNonEmptyString(
      record.abaProdutosServicosHtml,
      'abaProdutosServicosHtml',
    );
    const abaTotaisHtml = this.requireNonEmptyString(record.abaTotaisHtml, 'abaTotaisHtml');
    const abaCobrancaHtml = this.requireNonEmptyString(record.abaCobrancaHtml, 'abaCobrancaHtml');

    if (typeof record.cancelado !== 'boolean') {
      throw new FiscalNoteParseFailedError('SEFAZ-PI JSON response has invalid cancelado flag.');
    }

    if (record.eventos !== undefined && record.eventos !== null && !Array.isArray(record.eventos)) {
      throw new FiscalNoteParseFailedError('SEFAZ-PI JSON response has invalid eventos field.');
    }

    const numero =
      typeof record.numero === 'string' || typeof record.numero === 'number' || record.numero === null
        ? record.numero
        : undefined;
    const versao = typeof record.versao === 'string' || record.versao === null ? record.versao : undefined;

    return {
      chaveNfe,
      abaNfeHtml,
      abaEmitenteHtml,
      abaProdutosServicosHtml,
      abaTotaisHtml,
      abaCobrancaHtml,
      cancelado: record.cancelado,
      ...(numero !== undefined ? { numero } : {}),
      ...(versao !== undefined ? { versao } : {}),
      ...(record.eventos !== undefined ? { eventos: record.eventos as SefazPiEvento[] | null } : {}),
    };
  }

  private requireNonEmptyString(value: unknown, fieldName: string): string {
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new FiscalNoteParseFailedError(`SEFAZ-PI JSON response is missing required field: ${fieldName}.`);
    }

    return value;
  }
}

class RetryableStatusError extends Error {
  constructor(readonly status: number) {
    super(`Retryable SEFAZ-PI HTTP status ${status}`);
  }
}

class NonRetryableStatusError extends Error {
  constructor(readonly status: number) {
    super(`Non-retryable SEFAZ-PI HTTP status ${status}`);
  }
}
