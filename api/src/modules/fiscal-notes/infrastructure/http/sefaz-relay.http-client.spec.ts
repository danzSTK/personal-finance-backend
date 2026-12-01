import { type FiscalNotesConfig } from '@/config/fiscal-notes.config';
import {
  FiscalNoteResponseTooLargeError,
  SefazRelayMisconfiguredError,
  SefazTemporarilyUnavailableError,
  SefazTimeoutError,
} from '@/modules/fiscal-notes/application/errors';
import {
  FiscalNoteFailureOrigins,
  FiscalNoteQueryChannels,
  FiscalNoteSupportedUfs,
  SEFAZ_RELAY_ENDPOINT_PATH,
  SEFAZ_RELAY_ENVELOPE_OVERHEAD_BYTES,
  SEFAZ_RELAY_PROTOCOL_VERSION,
  SEFAZ_RELAY_SECRET_HEADER,
  SefazRelayErrorCodes,
  SefazRelayOperations,
} from '@/modules/fiscal-notes/domain/constants/fiscal-notes.constants';
import {
  SefazRelayHttpClient,
  type SefazRelayRequest,
} from '@/modules/fiscal-notes/infrastructure/http/sefaz-relay.http-client';
import { REQUEST_ID_HEADER, runWithRequestLogContext } from '@/shared/observability';

function createConfig(overrides: Partial<FiscalNotesConfig['relay']> = {}): FiscalNotesConfig {
  return {
    sefazCe: {
      baseUrl: 'http://nfce.sefaz.ce.gov.br',
    },
    sefazPi: {
      baseUrl: 'https://www.sefaz.pi.gov.br',
    },
    relay: {
      url: 'https://danfy-sefaz-relay.vercel.app',
      secret: 'relay-secret-with-at-least-32-chars-ok',
      timeoutOverheadMs: 2000,
      ...overrides,
    },
    http: {
      timeoutMs: 1000,
      retryBackoffMs: 10,
      maxResponseBytes: 1_048_576,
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

const SAMPLE_CE_REQUEST: SefazRelayRequest = {
  protocolVersion: SEFAZ_RELAY_PROTOCOL_VERSION,
  uf: FiscalNoteSupportedUfs.CE,
  operation: FiscalNoteQueryChannels.QRCODE_V3,
  payload: {
    chave_acesso: '23261003539462000250651030000760541443208780',
    versao_qrcode: '3',
    tipo_ambiente: '1',
  },
};

const SAMPLE_PI_REQUEST: SefazRelayRequest = {
  protocolVersion: SEFAZ_RELAY_PROTOCOL_VERSION,
  uf: FiscalNoteSupportedUfs.PI,
  operation: SefazRelayOperations.KEY_LOOKUP,
  payload: {
    accessKey: '22261163503007000499650170000488461261148860',
  },
};

describe('SefazRelayHttpClient', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
  });

  describe('isEnabled', () => {
    it('returns true when both relay url and secret are configured', () => {
      const client = new SefazRelayHttpClient(createConfig());
      expect(client.isEnabled()).toBe(true);
    });

    it('returns false when url or secret is null', () => {
      expect(new SefazRelayHttpClient(createConfig({ url: null })).isEnabled()).toBe(false);
      expect(new SefazRelayHttpClient(createConfig({ secret: null })).isEnabled()).toBe(false);
    });
  });

  describe('execute', () => {
    it('posts to relay endpoint with X-Relay-Secret, X-Request-Id, redirect:error and returns ok:true upstream response', async () => {
      const fetchMock = jest.fn().mockResolvedValue(
        createJsonResponse({
          protocolVersion: 'v1',
          ok: true,
          upstreamStatus: 200,
          upstreamContentType: 'application/json; charset=utf-8',
          body: '{"chaveNfe":"2226"}',
          durationMs: 250,
          region: 'gru1',
        }),
      );
      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new SefazRelayHttpClient(createConfig());

      const response = await runWithRequestLogContext('req-relay-123', () => client.execute(SAMPLE_PI_REQUEST));

      expect(response).toEqual({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: '{"chaveNfe":"2226"}',
      });
      expect(fetchMock).toHaveBeenCalledWith(
        `https://danfy-sefaz-relay.vercel.app${SEFAZ_RELAY_ENDPOINT_PATH}`,
        expect.objectContaining({
          method: 'POST',
          redirect: 'error',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            [SEFAZ_RELAY_SECRET_HEADER]: 'relay-secret-with-at-least-32-chars-ok',
            [REQUEST_ID_HEADER]: 'req-relay-123',
          },
          body: JSON.stringify(SAMPLE_PI_REQUEST),
        }),
      );
    });

    it('omits X-Request-Id header when observability context is absent and returns null contentType when missing', async () => {
      const fetchMock = jest.fn().mockResolvedValue(
        createJsonResponse({
          protocolVersion: 'v1',
          ok: true,
          upstreamStatus: 404,
          body: '{"error":"NFC-e não encontrada"}',
        }),
      );
      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new SefazRelayHttpClient(createConfig());
      const response = await client.execute(SAMPLE_PI_REQUEST);

      expect(response).toEqual({
        status: 404,
        contentType: null,
        body: '{"error":"NFC-e não encontrada"}',
      });
      const firstCall = fetchMock.mock.calls[0] as [string, { headers: Record<string, string> }];
      const callHeaders = firstCall[1].headers;
      expect(callHeaders).not.toHaveProperty(REQUEST_ID_HEADER);
    });

    it.each([400, 401])('throws SefazRelayMisconfiguredError on HTTP %s from relay', async relayStatus => {
      const fetchMock = jest.fn().mockResolvedValue(createJsonResponse({ ok: false }, relayStatus));
      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new SefazRelayHttpClient(createConfig());

      let caught: unknown;
      try {
        await client.execute(SAMPLE_CE_REQUEST);
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(SefazRelayMisconfiguredError);
      expect((caught as SefazRelayMisconfiguredError).relayStatus).toBe(relayStatus);
      expect((caught as SefazRelayMisconfiguredError).failureOrigin).toBe(FiscalNoteFailureOrigins.RELAY);
    });

    it.each([405, 500, 502, 503, 504])(
      'throws SefazTemporarilyUnavailableError with failureOrigin=relay on HTTP %s from relay',
      async relayStatus => {
        const fetchMock = jest.fn().mockResolvedValue(createJsonResponse({ ok: false }, relayStatus));
        global.fetch = fetchMock as unknown as typeof fetch;

        const client = new SefazRelayHttpClient(createConfig());

        let caught: unknown;
        try {
          await client.execute(SAMPLE_CE_REQUEST);
        } catch (error) {
          caught = error;
        }

        expect(caught).toBeInstanceOf(SefazTemporarilyUnavailableError);
        expect((caught as SefazTemporarilyUnavailableError).httpStatus).toBe(relayStatus);
        expect((caught as SefazTemporarilyUnavailableError).failureOrigin).toBe(FiscalNoteFailureOrigins.RELAY);
      },
    );

    it('throws SefazTimeoutError with failureOrigin=relay on AbortError talking to relay', async () => {
      const abortError = Object.assign(new Error('Aborted'), { name: 'AbortError' });
      global.fetch = jest.fn().mockRejectedValue(abortError) as unknown as typeof fetch;

      const client = new SefazRelayHttpClient(createConfig());

      let caught: unknown;
      try {
        await client.execute(SAMPLE_CE_REQUEST);
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(SefazTimeoutError);
      expect((caught as SefazTimeoutError).failureOrigin).toBe(FiscalNoteFailureOrigins.RELAY);
    });

    it('uses timeoutMs + relay.timeoutOverheadMs for request abort timeout', async () => {
      jest.useFakeTimers();
      const config = createConfig({ timeoutOverheadMs: 2500 });
      config.http.timeoutMs = 1500;

      global.fetch = jest.fn((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
          });
        });
      }) as unknown as typeof fetch;

      const client = new SefazRelayHttpClient(config);
      const promise = client.execute(SAMPLE_CE_REQUEST);
      const rejection = expect(promise).rejects.toMatchObject({
        failureOrigin: FiscalNoteFailureOrigins.RELAY,
      });

      await jest.advanceTimersByTimeAsync(3999);
      await jest.advanceTimersByTimeAsync(1);
      await rejection;
    });

    it('throws SefazTemporarilyUnavailableError with failureOrigin=relay on network TypeError talking to relay', async () => {
      global.fetch = jest.fn().mockRejectedValue(new TypeError('fetch failed')) as unknown as typeof fetch;

      const client = new SefazRelayHttpClient(createConfig());

      let caught: unknown;
      try {
        await client.execute(SAMPLE_CE_REQUEST);
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(SefazTemporarilyUnavailableError);
      expect((caught as SefazTemporarilyUnavailableError).httpStatus).toBeUndefined();
      expect((caught as SefazTemporarilyUnavailableError).failureOrigin).toBe(FiscalNoteFailureOrigins.RELAY);
    });

    it('throws SefazTemporarilyUnavailableError with failureOrigin=relay on invalid JSON or malformed envelope', async () => {
      global.fetch = jest.fn().mockResolvedValueOnce(createJsonResponse('{bad-json', 200)) as unknown as typeof fetch;
      const client = new SefazRelayHttpClient(createConfig());

      await expect(client.execute(SAMPLE_CE_REQUEST)).rejects.toMatchObject({
        message: 'Invalid response received from SEFAZ BR relay.',
        failureOrigin: FiscalNoteFailureOrigins.RELAY,
      });

      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(
          createJsonResponse({ ok: true, upstreamStatus: '200', body: 'x' }, 200),
        ) as unknown as typeof fetch;

      await expect(client.execute(SAMPLE_CE_REQUEST)).rejects.toMatchObject({
        message: 'Invalid response received from SEFAZ BR relay.',
        failureOrigin: FiscalNoteFailureOrigins.RELAY,
      });
    });

    it('maps envelope ok:false error codes to SEFAZ or RELAY errors accurately', async () => {
      const client = new SefazRelayHttpClient(createConfig());

      global.fetch = jest.fn().mockResolvedValueOnce(
        createJsonResponse({
          protocolVersion: 'v1',
          ok: false,
          failureOrigin: 'sefaz',
          errorCode: SefazRelayErrorCodes.UPSTREAM_TIMEOUT,
        }),
      ) as unknown as typeof fetch;
      await expect(client.execute(SAMPLE_CE_REQUEST)).rejects.toMatchObject({
        code: 'SEFAZ_TIMEOUT',
        failureOrigin: FiscalNoteFailureOrigins.SEFAZ,
      });

      global.fetch = jest.fn().mockResolvedValueOnce(
        createJsonResponse({
          protocolVersion: 'v1',
          ok: false,
          failureOrigin: 'sefaz',
          errorCode: SefazRelayErrorCodes.UPSTREAM_RESPONSE_TOO_LARGE,
        }),
      ) as unknown as typeof fetch;
      await expect(client.execute(SAMPLE_CE_REQUEST)).rejects.toThrow(FiscalNoteResponseTooLargeError);

      global.fetch = jest.fn().mockResolvedValueOnce(
        createJsonResponse({
          protocolVersion: 'v1',
          ok: false,
          failureOrigin: 'sefaz',
          errorCode: SefazRelayErrorCodes.UPSTREAM_NETWORK_ERROR,
        }),
      ) as unknown as typeof fetch;
      await expect(client.execute(SAMPLE_CE_REQUEST)).rejects.toMatchObject({
        code: 'SEFAZ_TEMPORARILY_UNAVAILABLE',
        failureOrigin: FiscalNoteFailureOrigins.SEFAZ,
      });

      global.fetch = jest.fn().mockResolvedValueOnce(
        createJsonResponse({
          protocolVersion: 'v1',
          ok: false,
          failureOrigin: 'relay',
          errorCode: 'RELAY_INTERNAL_FAILURE',
        }),
      ) as unknown as typeof fetch;
      await expect(client.execute(SAMPLE_CE_REQUEST)).rejects.toMatchObject({
        code: 'SEFAZ_TEMPORARILY_UNAVAILABLE',
        failureOrigin: FiscalNoteFailureOrigins.RELAY,
      });
    });

    it('enforces maxResponseBytes on decoded envelope body and envelope overhead cap on HTTP stream', async () => {
      const config = createConfig();
      config.http.maxResponseBytes = 100;
      const client = new SefazRelayHttpClient(config);

      global.fetch = jest.fn().mockResolvedValueOnce(
        createJsonResponse({
          protocolVersion: 'v1',
          ok: true,
          upstreamStatus: 200,
          body: 'a'.repeat(101),
        }),
      ) as unknown as typeof fetch;

      await expect(client.execute(SAMPLE_CE_REQUEST)).rejects.toThrow(FiscalNoteResponseTooLargeError);

      global.fetch = jest.fn().mockResolvedValueOnce(
        createJsonResponse({ ok: true, upstreamStatus: 200, body: 'ok' }, 200, {
          'content-length': String(100 + SEFAZ_RELAY_ENVELOPE_OVERHEAD_BYTES + 1),
        }),
      ) as unknown as typeof fetch;

      await expect(client.execute(SAMPLE_CE_REQUEST)).rejects.toThrow(FiscalNoteResponseTooLargeError);
    });
  });
});
