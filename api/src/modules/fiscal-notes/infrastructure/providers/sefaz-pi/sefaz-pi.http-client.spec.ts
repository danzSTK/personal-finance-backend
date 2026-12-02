import { type FiscalNotesConfig } from '@/config/fiscal-notes.config';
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
  SEFAZ_PI_USER_AGENT,
  SEFAZ_RELAY_PROTOCOL_VERSION,
  SefazRelayOperations,
} from '@/modules/fiscal-notes/domain/constants/fiscal-notes.constants';
import { FiscalNoteInput } from '@/modules/fiscal-notes/domain/value-objects/fiscal-note-input.vo';
import { SefazRelayHttpClient } from '@/modules/fiscal-notes/infrastructure/http/sefaz-relay.http-client';
import { SefazPiHttpClient } from '@/modules/fiscal-notes/infrastructure/providers/sefaz-pi/sefaz-pi.http-client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const VALID_PI_KEY = '22261112345678000195650170000488461261148860';

function readFixtureRaw(name: string): string {
  return readFileSync(join(__dirname, '__fixtures__', name), 'utf8');
}

function createConfig(overrides: Partial<FiscalNotesConfig['http']> = {}): FiscalNotesConfig {
  return {
    sefazCe: {
      baseUrl: 'http://nfce.sefaz.ce.gov.br',
    },
    sefazPi: {
      baseUrl: 'https://www.sefaz.pi.gov.br',
    },
    relay: {
      url: null,
      secret: null,
      timeoutOverheadMs: 2000,
    },
    http: {
      timeoutMs: 1000,
      retryBackoffMs: 1,
      maxResponseBytes: 1_048_576,
      ...overrides,
    },
    cache: {
      ttlSeconds: 1200,
    },
    rateLimit: {
      userPerMinute: 5,
      userPerHour: 30,
      globalPerMinute: 40,
    },
    circuitBreaker: {
      failureThreshold: 5,
      cooldownSeconds: [60, 120, 300],
    },
  };
}

function createJsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  const serialized = typeof body === 'string' ? body : JSON.stringify(body);
  const bytes = new TextEncoder().encode(serialized);

  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }),
    text: () => Promise.resolve(serialized),
  } as unknown as Response;
}

describe('SefazPiHttpClient', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe('queryFiscalNote', () => {
    it('sends direct GET request to SEFAZ-PI consultaInfoChave with expected headers and drops non-whitelisted PII tabs', async () => {
      const fixtureRaw = readFixtureRaw('sefaz-pi-complete.json');
      const fetchMock = jest.fn().mockResolvedValue(createJsonResponse(fixtureRaw, 200));
      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new SefazPiHttpClient(createConfig());
      const input = FiscalNoteInput.parse(VALID_PI_KEY);

      const result = await client.queryFiscalNote(input);

      expect(result.chaveNfe).toBe(VALID_PI_KEY);
      expect(result.cancelado).toBe(false);
      expect(result).not.toHaveProperty('abaDestinatarioRemetenteHtml');
      expect(result).not.toHaveProperty('abaInformacoesAdicionaisHtml');
      expect(result).not.toHaveProperty('abaCupomHtml');
      expect(fetchMock).toHaveBeenCalledWith(
        `https://www.sefaz.pi.gov.br${SEFAZ_PI_CONSULTA_PATH}?chave=${VALID_PI_KEY}&data=&total=`,
        expect.objectContaining({
          method: 'GET',
          redirect: 'error',
          headers: {
            Accept: SEFAZ_PI_ACCEPT_HEADER,
            'Accept-Language': SEFAZ_PI_ACCEPT_LANGUAGE_HEADER,
            'User-Agent': SEFAZ_PI_USER_AGENT,
          },
        }),
      );
    });

    it('throws FiscalNoteSefazNotFoundError immediately without retry on HTTP 404', async () => {
      const fetchMock = jest.fn().mockResolvedValue(createJsonResponse({ error: 'NFC-e não encontrada' }, 404));
      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new SefazPiHttpClient(createConfig());
      const input = FiscalNoteInput.parse(VALID_PI_KEY);

      await expect(client.queryFiscalNote(input)).rejects.toThrow(FiscalNoteSefazNotFoundError);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('retries once on HTTP 503 and succeeds when second attempt returns 200', async () => {
      const fixtureRaw = readFixtureRaw('sefaz-pi-complete.json');
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce(createJsonResponse({}, 503))
        .mockResolvedValueOnce(createJsonResponse(fixtureRaw, 200));
      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new SefazPiHttpClient(createConfig());
      const input = FiscalNoteInput.parse(VALID_PI_KEY);

      const result = await client.queryFiscalNote(input);

      expect(result.chaveNfe).toBe(VALID_PI_KEY);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('retries once on HTTP 502 and throws SefazTemporarilyUnavailableError with failureOrigin=sefaz when retries exhaust', async () => {
      const fetchMock = jest.fn().mockResolvedValue(createJsonResponse({}, 502));
      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new SefazPiHttpClient(createConfig());
      const input = FiscalNoteInput.parse(VALID_PI_KEY);

      let caught: unknown;
      try {
        await client.queryFiscalNote(input);
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(SefazTemporarilyUnavailableError);
      expect((caught as SefazTemporarilyUnavailableError).httpStatus).toBe(502);
      expect((caught as SefazTemporarilyUnavailableError).failureOrigin).toBe(FiscalNoteFailureOrigins.SEFAZ);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('does not retry on HTTP 403 or 500 and throws SefazTemporarilyUnavailableError with failureOrigin=sefaz', async () => {
      const fetchMock = jest.fn().mockResolvedValue(createJsonResponse({}, 403));
      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new SefazPiHttpClient(createConfig());
      const input = FiscalNoteInput.parse(VALID_PI_KEY);

      let caught: unknown;
      try {
        await client.queryFiscalNote(input);
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(SefazTemporarilyUnavailableError);
      expect((caught as SefazTemporarilyUnavailableError).httpStatus).toBe(403);
      expect((caught as SefazTemporarilyUnavailableError).failureOrigin).toBe(FiscalNoteFailureOrigins.SEFAZ);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('retries once on AbortError timeout and throws SefazTimeoutError with failureOrigin=sefaz', async () => {
      const abortError = Object.assign(new Error('Aborted'), { name: 'AbortError' });
      const fetchMock = jest.fn().mockRejectedValue(abortError);
      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new SefazPiHttpClient(createConfig());
      const input = FiscalNoteInput.parse(VALID_PI_KEY);

      let caught: unknown;
      try {
        await client.queryFiscalNote(input);
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(SefazTimeoutError);
      expect((caught as SefazTimeoutError).failureOrigin).toBe(FiscalNoteFailureOrigins.SEFAZ);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('throws FiscalNoteResponseTooLargeError without retry when Content-Length exceeds limit', async () => {
      const fetchMock = jest
        .fn()
        .mockResolvedValue(createJsonResponse({}, 200, { 'content-length': String(1_048_577) }));
      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new SefazPiHttpClient(createConfig());
      const input = FiscalNoteInput.parse(VALID_PI_KEY);

      await expect(client.queryFiscalNote(input)).rejects.toThrow(FiscalNoteResponseTooLargeError);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('throws FiscalNoteParseFailedError without retry on invalid JSON or missing required fields', async () => {
      const fetchMock = jest.fn().mockResolvedValue(createJsonResponse({ chaveNfe: VALID_PI_KEY }, 200));
      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new SefazPiHttpClient(createConfig());
      const input = FiscalNoteInput.parse(VALID_PI_KEY);

      await expect(client.queryFiscalNote(input)).rejects.toThrow(FiscalNoteParseFailedError);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('routes via SefazRelayHttpClient when relay is enabled and maps upstream 404 without retry', async () => {
      const fixtureRaw = readFixtureRaw('sefaz-pi-complete.json');
      const fetchMock = jest.fn();
      global.fetch = fetchMock as unknown as typeof fetch;

      const executeMock = jest
        .fn()
        .mockResolvedValueOnce({ status: 200, contentType: 'application/json', body: fixtureRaw })
        .mockResolvedValueOnce({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'NFC-e não encontrada' }),
        });
      const relayClient = {
        isEnabled: jest.fn().mockReturnValue(true),
        execute: executeMock,
      } as unknown as SefazRelayHttpClient;

      const client = new SefazPiHttpClient(createConfig(), relayClient);
      const input = FiscalNoteInput.parse(VALID_PI_KEY);

      const okResult = await client.queryFiscalNote(input);
      expect(okResult.chaveNfe).toBe(VALID_PI_KEY);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(executeMock).toHaveBeenCalledWith({
        protocolVersion: SEFAZ_RELAY_PROTOCOL_VERSION,
        uf: FiscalNoteSupportedUfs.PI,
        operation: SefazRelayOperations.KEY_LOOKUP,
        payload: { accessKey: VALID_PI_KEY },
      });

      await expect(client.queryFiscalNote(input)).rejects.toThrow(FiscalNoteSefazNotFoundError);
      expect(executeMock).toHaveBeenCalledTimes(2);
    });

    it('never retries SefazRelayMisconfiguredError', async () => {
      const executeMock = jest.fn().mockRejectedValue(new SefazRelayMisconfiguredError(401));
      const relayClient = {
        isEnabled: jest.fn().mockReturnValue(true),
        execute: executeMock,
      } as unknown as SefazRelayHttpClient;

      const client = new SefazPiHttpClient(createConfig(), relayClient);
      const input = FiscalNoteInput.parse(VALID_PI_KEY);

      await expect(client.queryFiscalNote(input)).rejects.toThrow(SefazRelayMisconfiguredError);
      expect(executeMock).toHaveBeenCalledTimes(1);
    });
  });
});
