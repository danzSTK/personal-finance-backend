import fiscalNotesConfig, { type FiscalNotesConfig } from '@/config/fiscal-notes.config';
import {
  FiscalNoteParseFailedError,
  FiscalNoteResponseTooLargeError,
  SefazRelayMisconfiguredError,
  SefazTemporarilyUnavailableError,
  SefazTimeoutError,
} from '@/modules/fiscal-notes/application/errors';
import {
  FiscalNoteEnvironments,
  FiscalNoteFailureOrigins,
  FiscalNoteQrVersions,
  type FiscalNoteQueryChannel,
  FiscalNoteQueryChannels,
  FiscalNoteSupportedUfs,
  SEFAZ_CE_MAX_RETRY_ATTEMPTS,
  SEFAZ_CE_PATHS,
  SEFAZ_CE_RETRYABLE_STATUS_CODES,
  SEFAZ_CE_USER_AGENT,
  SEFAZ_RELAY_PROTOCOL_VERSION,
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

export interface SefazCeApiResponse {
  xml?: string;
  erro?: string;
}

const HEADER_CONTENT_TYPE = 'Content-Type';
const HEADER_ACCEPT = 'Accept';
const HEADER_USER_AGENT = 'User-Agent';
const APPLICATION_JSON = 'application/json';

@Injectable()
export class SefazCeHttpClient {
  private readonly baseUrl: string;

  constructor(
    @Inject(fiscalNotesConfig.KEY)
    private readonly config: FiscalNotesConfig,
    @Optional()
    private readonly relayClient?: SefazRelayHttpClient,
  ) {
    this.baseUrl = validateHttpBaseUrl(config.sefazCe.baseUrl, 'SEFAZ-CE');
  }

  async queryFiscalNote(input: FiscalNoteInput): Promise<SefazCeApiResponse> {
    const effectiveChannel = this.resolveEffectiveChannel(input);
    const endpointPath =
      effectiveChannel === FiscalNoteQueryChannels.QRCODE_V2 ? SEFAZ_CE_PATHS.QRCODE_V2 : SEFAZ_CE_PATHS.QRCODE_V3;
    const url = `${this.baseUrl}${endpointPath}`;
    const payload = this.buildPayload(input, effectiveChannel);

    for (let attempt = 0; attempt <= SEFAZ_CE_MAX_RETRY_ATTEMPTS; attempt += 1) {
      const hasRetryRemaining = attempt < SEFAZ_CE_MAX_RETRY_ATTEMPTS;

      try {
        return await this.executeAttempt(url, effectiveChannel, payload);
      } catch (error: unknown) {
        if (
          error instanceof SefazRelayMisconfiguredError ||
          error instanceof FiscalNoteResponseTooLargeError ||
          error instanceof FiscalNoteParseFailedError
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

  private async executeAttempt(
    url: string,
    effectiveChannel: FiscalNoteQueryChannel,
    payload: Record<string, unknown>,
  ): Promise<SefazCeApiResponse> {
    if (this.relayClient?.isEnabled()) {
      const upstream = await this.relayClient.execute({
        protocolVersion: SEFAZ_RELAY_PROTOCOL_VERSION,
        uf: FiscalNoteSupportedUfs.CE,
        operation: effectiveChannel,
        payload,
      });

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
        method: 'POST',
        headers: {
          [HEADER_CONTENT_TYPE]: APPLICATION_JSON,
          [HEADER_ACCEPT]: APPLICATION_JSON,
          [HEADER_USER_AGENT]: SEFAZ_CE_USER_AGENT,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
        redirect: 'error',
      });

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
    if (SEFAZ_CE_RETRYABLE_STATUS_CODES.includes(status)) {
      throw new RetryableStatusError(status);
    }

    throw new NonRetryableStatusError(status);
  }

  private parseApiResponse(rawText: string): SefazCeApiResponse {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new FiscalNoteParseFailedError('Invalid JSON response received from SEFAZ-CE.');
    }

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new FiscalNoteParseFailedError('Unexpected JSON shape received from SEFAZ-CE.');
    }

    const record = parsed as Record<string, unknown>;
    const xml = typeof record.xml === 'string' && record.xml.trim().length > 0 ? record.xml : undefined;
    const erro = typeof record.erro === 'string' && record.erro.trim().length > 0 ? record.erro : undefined;

    if (!xml && !erro) {
      throw new FiscalNoteParseFailedError('SEFAZ-CE JSON response contained neither xml nor erro.');
    }

    return {
      ...(xml !== undefined ? { xml } : {}),
      ...(erro !== undefined ? { erro } : {}),
    };
  }

  private resolveEffectiveChannel(input: FiscalNoteInput): FiscalNoteQueryChannel {
    if (input.channel === FiscalNoteQueryChannels.QRCODE_V3 || (input.isContingency && !input.contingencyDigestValue)) {
      return FiscalNoteQueryChannels.QRCODE_V3;
    }

    return FiscalNoteQueryChannels.QRCODE_V2;
  }

  private buildPayload(input: FiscalNoteInput, effectiveChannel: FiscalNoteQueryChannel): Record<string, unknown> {
    if (effectiveChannel === FiscalNoteQueryChannels.QRCODE_V2) {
      return {
        chave_acesso: input.accessKey,
        versao_qrcode: FiscalNoteQrVersions.V2,
        tipo_ambiente: FiscalNoteEnvironments.PRODUCTION,
        identificador_csc: input.cscId,
        codigo_hash: input.qrHash,
        ...(input.isContingency
          ? {
              dia_emissao: input.contingencyIssueDay,
              valor_total: input.contingencyTotalAmount,
              dig_val: input.contingencyDigestValue,
            }
          : {}),
      };
    }

    return {
      chave_acesso: input.accessKey,
      versao_qrcode: FiscalNoteQrVersions.V3,
      tipo_ambiente: FiscalNoteEnvironments.PRODUCTION,
    };
  }
}

class RetryableStatusError extends Error {
  constructor(readonly status: number) {
    super(`Retryable SEFAZ-CE HTTP status ${status}`);
  }
}

class NonRetryableStatusError extends Error {
  constructor(readonly status: number) {
    super(`Non-retryable SEFAZ-CE HTTP status ${status}`);
  }
}
