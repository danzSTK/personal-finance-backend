import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { PassThrough } from 'node:stream';
import { describe, it } from 'node:test';
import healthAdapter from '../api/v1/health';
import relayAdapter from '../api/v1/sefaz-relay';
import {
  RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS,
  RELAY_ERROR_CODES,
  RELAY_FAILURE_ORIGINS,
  RELAY_LOG_EVENTS,
  RELAY_MAX_REQUEST_BYTES,
  RELAY_MAX_RESPONSE_BYTES,
  RELAY_MAX_UPSTREAM_TIMEOUT_MS,
  RELAY_MIN_UPSTREAM_TIMEOUT_MS,
  RELAY_OPERATIONS,
  RELAY_PROTOCOL_VERSION,
  RELAY_SERVICE_NAME,
  RELAY_SUPPORTED_UFS,
  RELAY_UPSTREAM_ERROR_CODES,
} from '../src/core/relay.contract';
import { handleHealthRequest, handleRelayRequest } from '../src/core/relay.handler';
import { executeUpstreamRequest, resolveUpstreamTimeoutMs } from '../src/core/relay.http';

const VALID_SECRET = 'super-secret-relay-key-with-at-least-32-chars';
const CE_ACCESS_KEY = '23261003539462000250651030000760541443208780';
const PI_ACCESS_KEY = '22261163503007000499650170000488461261148860';

function createValidCeV2Body(extra: Record<string, unknown> = {}, topExtra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    protocolVersion: RELAY_PROTOCOL_VERSION,
    uf: '23',
    operation: RELAY_OPERATIONS.QRCODE_V2,
    ...topExtra,
    payload: {
      chave_acesso: CE_ACCESS_KEY,
      versao_qrcode: '2',
      tipo_ambiente: '1',
      identificador_csc: '1',
      codigo_hash: 'ABCDEF123456',
      ...extra,
    },
  });
}

function createValidCeV3Body(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    protocolVersion: RELAY_PROTOCOL_VERSION,
    uf: '23',
    operation: RELAY_OPERATIONS.QRCODE_V3,
    payload: {
      chave_acesso: CE_ACCESS_KEY,
      versao_qrcode: '3',
      tipo_ambiente: '1',
      ...extra,
    },
  });
}

function createValidPiBody(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    protocolVersion: RELAY_PROTOCOL_VERSION,
    uf: '22',
    operation: RELAY_OPERATIONS.KEY_LOOKUP,
    payload: {
      accessKey: PI_ACCESS_KEY,
      ...extra,
    },
  });
}

describe('sefaz-relay core handler', () => {
  describe('configuration and authentication', () => {
    it('returns 500 RELAY_NOT_CONFIGURED when secret env is missing', async () => {
      const logs: string[] = [];
      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET },
        rawBody: createValidPiBody(),
        env: { VERCEL_REGION: 'gru1' },
        logger: line => logs.push(line),
      });

      assert.equal(result.statusCode, 500);
      assert.deepEqual(result.body, {
        protocolVersion: RELAY_PROTOCOL_VERSION,
        ok: false,
        failureOrigin: RELAY_FAILURE_ORIGINS.RELAY,
        errorCode: RELAY_ERROR_CODES.RELAY_NOT_CONFIGURED,
      });
      assert.equal(logs.length, 1);
    });

    it('returns 500 RELAY_NOT_CONFIGURED when secret env has fewer than 32 characters', async () => {
      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': 'too-short-secret' },
        rawBody: createValidPiBody(),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: 'too-short-secret' },
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 500);
      assert.deepEqual(result.body, {
        protocolVersion: RELAY_PROTOCOL_VERSION,
        ok: false,
        failureOrigin: RELAY_FAILURE_ORIGINS.RELAY,
        errorCode: RELAY_ERROR_CODES.RELAY_NOT_CONFIGURED,
      });
    });

    it('returns 401 RELAY_UNAUTHORIZED when x-relay-secret header is missing', async () => {
      const result = await handleRelayRequest({
        method: 'POST',
        headers: {},
        rawBody: createValidPiBody(),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET },
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 401);
      assert.deepEqual(result.body, {
        protocolVersion: RELAY_PROTOCOL_VERSION,
        ok: false,
        failureOrigin: RELAY_FAILURE_ORIGINS.RELAY,
        errorCode: RELAY_ERROR_CODES.RELAY_UNAUTHORIZED,
      });
    });

    it('returns 401 RELAY_UNAUTHORIZED when x-relay-secret header does not match (including different length)', async () => {
      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'X-Relay-Secret': 'wrong-secret' },
        rawBody: createValidPiBody(),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET },
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 401);
      assert.deepEqual(result.body, {
        protocolVersion: RELAY_PROTOCOL_VERSION,
        ok: false,
        failureOrigin: RELAY_FAILURE_ORIGINS.RELAY,
        errorCode: RELAY_ERROR_CODES.RELAY_UNAUTHORIZED,
      });
    });
  });

  describe('method and payload limits', () => {
    it('returns 405 RELAY_METHOD_NOT_ALLOWED for non-POST requests', async () => {
      const result = await handleRelayRequest({
        method: 'GET',
        headers: { 'x-relay-secret': VALID_SECRET },
        rawBody: '',
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET },
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 405);
      assert.deepEqual(result.body, {
        protocolVersion: RELAY_PROTOCOL_VERSION,
        ok: false,
        failureOrigin: RELAY_FAILURE_ORIGINS.RELAY,
        errorCode: RELAY_ERROR_CODES.RELAY_METHOD_NOT_ALLOWED,
      });
    });

    it('returns 413 RELAY_PAYLOAD_TOO_LARGE when rawBody exceeds 4096 bytes', async () => {
      const oversized = 'a'.repeat(RELAY_MAX_REQUEST_BYTES + 1);
      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET },
        rawBody: oversized,
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET },
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 413);
      assert.deepEqual(result.body, {
        protocolVersion: RELAY_PROTOCOL_VERSION,
        ok: false,
        failureOrigin: RELAY_FAILURE_ORIGINS.RELAY,
        errorCode: RELAY_ERROR_CODES.RELAY_PAYLOAD_TOO_LARGE,
      });
    });

    it('returns 413 RELAY_PAYLOAD_TOO_LARGE when bodyTooLarge flag is set', async () => {
      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET },
        rawBody: '',
        bodyTooLarge: true,
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET },
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 413);
      assert.equal(result.body.ok, false);
      assert.equal(result.body.errorCode, RELAY_ERROR_CODES.RELAY_PAYLOAD_TOO_LARGE);
    });
  });

  describe('allowlist validation and anti-SSRF', () => {
    it('returns 400 RELAY_INVALID_REQUEST for invalid JSON', async () => {
      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET },
        rawBody: '{not-valid-json',
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET },
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 400);
      assert.deepEqual(result.body, {
        protocolVersion: RELAY_PROTOCOL_VERSION,
        ok: false,
        failureOrigin: RELAY_FAILURE_ORIGINS.RELAY,
        errorCode: RELAY_ERROR_CODES.RELAY_INVALID_REQUEST,
      });
    });

    it('returns 400 RELAY_INVALID_REQUEST for unsupported UF', async () => {
      let fetchCalled = false;
      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET },
        rawBody: JSON.stringify({
          protocolVersion: RELAY_PROTOCOL_VERSION,
          uf: '35',
          operation: RELAY_OPERATIONS.KEY_LOOKUP,
          payload: { accessKey: PI_ACCESS_KEY },
        }),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET },
        fetchImpl: async () => {
          fetchCalled = true;
          return new Response('ok');
        },
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 400);
      assert.equal(fetchCalled, false);
      assert.equal(result.body.ok, false);
      assert.equal(result.body.errorCode, RELAY_ERROR_CODES.RELAY_INVALID_REQUEST);
    });

    it('returns 400 RELAY_INVALID_REQUEST for invalid accessKey length or non-digits', async () => {
      const invalidBodies = [
        JSON.stringify({
          protocolVersion: RELAY_PROTOCOL_VERSION,
          uf: '22',
          operation: RELAY_OPERATIONS.KEY_LOOKUP,
          payload: { accessKey: '12345' },
        }),
        JSON.stringify({
          protocolVersion: RELAY_PROTOCOL_VERSION,
          uf: '22',
          operation: RELAY_OPERATIONS.KEY_LOOKUP,
          payload: { accessKey: '2226116350300700049965017000048846126114886A' },
        }),
        createValidCeV3Body({ chave_acesso: '123' }),
      ];

      for (const rawBody of invalidBodies) {
        const result = await handleRelayRequest({
          method: 'POST',
          headers: { 'x-relay-secret': VALID_SECRET },
          rawBody,
          env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET },
          logger: () => undefined,
        });

        assert.equal(result.statusCode, 400);
        assert.equal(result.body.ok, false);
        assert.equal(result.body.errorCode, RELAY_ERROR_CODES.RELAY_INVALID_REQUEST);
      }
    });

    it('returns 400 RELAY_INVALID_REQUEST when extra anti-SSRF fields (url, host, path) are injected', async () => {
      const ssrfAttempts = [
        createValidCeV2Body({ url: 'http://169.254.169.254/latest/meta-data/' }),
        createValidCeV2Body({}, { host: 'evil.example.com' }),
        createValidCeV3Body({ path: '/admin' }),
        createValidPiBody({ url: 'https://evil.example.com' }),
      ];

      for (const rawBody of ssrfAttempts) {
        let fetchCalled = false;
        const result = await handleRelayRequest({
          method: 'POST',
          headers: { 'x-relay-secret': VALID_SECRET },
          rawBody,
          env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET },
          fetchImpl: async () => {
            fetchCalled = true;
            return new Response('ok');
          },
          logger: () => undefined,
        });

        assert.equal(result.statusCode, 400);
        assert.equal(fetchCalled, false);
        assert.equal(result.body.ok, false);
        assert.equal(result.body.errorCode, RELAY_ERROR_CODES.RELAY_INVALID_REQUEST);
      }
    });

    it('returns 400 RELAY_INVALID_REQUEST for partial contingency fields in CE qrcode_v2', async () => {
      const partialCases = [
        createValidCeV2Body({ dia_emissao: '15' }),
        createValidCeV2Body({ dia_emissao: '15', valor_total: '31.41' }),
        createValidCeV2Body({ dia_emissao: '15', valor_total: '31.41', dig_val: '' }),
        createValidCeV2Body({ tipo_ambiente: '2' }),
      ];

      for (const rawBody of partialCases) {
        const result = await handleRelayRequest({
          method: 'POST',
          headers: { 'x-relay-secret': VALID_SECRET },
          rawBody,
          env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET },
          logger: () => undefined,
        });

        assert.equal(result.statusCode, 400);
        assert.equal(result.body.ok, false);
        assert.equal(result.body.errorCode, RELAY_ERROR_CODES.RELAY_INVALID_REQUEST);
      }
    });
  });

  describe('allowlisted upstream routing and response propagation', () => {
    it('routes CE qrcode_v2 (normal and contingency) to fixed SEFAZ-CE endpoint with redirect:error', async () => {
      const captured: Array<{ url: string; init: RequestInit }> = [];

      const fetchImpl: typeof fetch = async (input, init) => {
        captured.push({ url: String(input), init: init ?? {} });
        return new Response('{"xml":"<NFe/>"}', {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      };

      const normalResult = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET, 'x-request-id': 'req-ce-v2-normal' },
        rawBody: createValidCeV2Body(),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET, VERCEL_REGION: 'gru1' },
        fetchImpl,
        logger: () => undefined,
      });

      const contingencyResult = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET, 'x-request-id': 'req-ce-v2-cont' },
        rawBody: createValidCeV2Body({
          dia_emissao: '15',
          valor_total: '31.41',
          dig_val: 'DIGEST123',
        }),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET, VERCEL_REGION: 'gru1' },
        fetchImpl,
        logger: () => undefined,
      });

      assert.equal(normalResult.statusCode, 200);
      assert.equal(normalResult.body.ok, true);
      if (normalResult.body.ok) {
        assert.equal(normalResult.body.upstreamStatus, 200);
        assert.equal(normalResult.body.upstreamContentType, 'application/json; charset=utf-8');
        assert.equal(normalResult.body.body, '{"xml":"<NFe/>"}');
        assert.equal(normalResult.body.region, 'gru1');
      }

      assert.equal(contingencyResult.statusCode, 200);
      assert.equal(captured.length, 2);

      for (const call of captured) {
        assert.equal(call.url, 'http://nfce.sefaz.ce.gov.br/nfce/api/notasFiscal/qrcodev2/');
        assert.equal(call.init.method, 'POST');
        assert.equal(call.init.redirect, 'error');
        assert.deepEqual(call.init.headers, {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'Danfy-FiscalNotes/1.0',
        });
      }

      const contPayload = JSON.parse(String(captured[1]?.init.body));
      assert.equal(contPayload.dia_emissao, '15');
      assert.equal(contPayload.valor_total, '31.41');
      assert.equal(contPayload.dig_val, 'DIGEST123');
    });

    it('routes CE qrcode_v3 to fixed SEFAZ-CE v3 endpoint', async () => {
      let calledUrl = '';
      let calledInit: RequestInit | undefined;

      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET },
        rawBody: createValidCeV3Body(),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET, VERCEL_REGION: 'gru1' },
        fetchImpl: async (input, init) => {
          calledUrl = String(input);
          calledInit = init;
          return new Response('{"xml":"<NFe/>"}', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        },
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 200);
      assert.equal(calledUrl, 'http://nfce.sefaz.ce.gov.br/nfce/api/notasFiscal/qrcodev3/');
      assert.equal(calledInit?.method, 'POST');
      assert.equal(calledInit?.redirect, 'error');
    });

    it('routes PI key_lookup to fixed SEFAZ-PI GET endpoint with browser-compatible headers', async () => {
      let calledUrl = '';
      let calledInit: RequestInit | undefined;

      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET },
        rawBody: createValidPiBody(),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET, VERCEL_REGION: 'gru1' },
        fetchImpl: async (input, init) => {
          calledUrl = String(input);
          calledInit = init;
          return new Response('{"chaveNfe":"22261163503007000499650170000488461261148860"}', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        },
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 200);
      assert.equal(
        calledUrl,
        `https://www.sefaz.pi.gov.br/nfce/api/consultaInfoChave?chave=${PI_ACCESS_KEY}&data=&total=`,
      );
      assert.equal(calledInit?.method, 'GET');
      assert.equal(calledInit?.redirect, 'error');
      assert.equal(calledInit?.body, undefined);

      const headers = calledInit?.headers as Record<string, string>;
      assert.match(headers['User-Agent'] ?? '', /Mozilla\/5\.0/);
      assert.equal(headers.Accept, 'application/json, text/plain, */*');
      assert.equal(headers['Accept-Language'], 'pt-BR,pt;q=0.9');
    });

    it('propagates upstream HTTP status 200, 404 and 503 inside HTTP 200 ok:true envelope', async () => {
      const statuses = [200, 404, 503];

      for (const upstreamStatus of statuses) {
        const result = await handleRelayRequest({
          method: 'POST',
          headers: { 'x-relay-secret': VALID_SECRET },
          rawBody: createValidPiBody(),
          env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET, VERCEL_REGION: 'gru1' },
          fetchImpl: async () =>
            new Response(`payload-${upstreamStatus}`, {
              status: upstreamStatus,
              headers: { 'content-type': 'application/json' },
            }),
          logger: () => undefined,
        });

        assert.equal(result.statusCode, 200);
        assert.equal(result.body.ok, true);
        if (result.body.ok) {
          assert.equal(result.body.upstreamStatus, upstreamStatus);
          assert.equal(result.body.body, `payload-${upstreamStatus}`);
          assert.equal(result.body.upstreamContentType, 'application/json');
        }
      }
    });
  });

  describe('upstream failures and limits', () => {
    it('maps AbortError to UPSTREAM_TIMEOUT inside HTTP 200 failureOrigin:sefaz envelope', async () => {
      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET },
        rawBody: createValidPiBody(),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET, VERCEL_REGION: 'gru1' },
        fetchImpl: async () => {
          const error = new Error('The operation was aborted');
          error.name = 'AbortError';
          throw error;
        },
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 200);
      assert.equal(result.body.ok, false);
      if (!result.body.ok && result.body.failureOrigin === RELAY_FAILURE_ORIGINS.SEFAZ) {
        assert.equal(result.body.errorCode, RELAY_UPSTREAM_ERROR_CODES.UPSTREAM_TIMEOUT);
        assert.equal(result.body.region, 'gru1');
      } else {
        assert.fail('Expected sefaz failure envelope');
      }
    });

    it('clamps upstream timeout env between 1000ms and 8000ms and aborts hung upstream', async () => {
      assert.equal(resolveUpstreamTimeoutMs({}), RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS);
      assert.equal(resolveUpstreamTimeoutMs({ RELAY_UPSTREAM_TIMEOUT_MS: '250' }), RELAY_MIN_UPSTREAM_TIMEOUT_MS);
      assert.equal(resolveUpstreamTimeoutMs({ RELAY_UPSTREAM_TIMEOUT_MS: '15000' }), RELAY_MAX_UPSTREAM_TIMEOUT_MS);
      assert.equal(
        resolveUpstreamTimeoutMs({ RELAY_UPSTREAM_TIMEOUT_MS: 'invalid' }),
        RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS,
      );

      const upstreamResult = await executeUpstreamRequest(
        {
          url: 'https://www.sefaz.pi.gov.br/nfce/api/consultaInfoChave?chave=1&data=&total=',
          method: 'GET',
          headers: {},
        },
        {
          timeoutMs: 25,
          fetchImpl: (_input, init) =>
            new Promise((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () => {
                const err = new Error('aborted');
                err.name = 'AbortError';
                reject(err);
              });
            }),
        },
      );

      assert.deepEqual(upstreamResult, {
        ok: false,
        errorCode: RELAY_UPSTREAM_ERROR_CODES.UPSTREAM_TIMEOUT,
      });
    });

    it('maps Content-Length > 1 MiB to UPSTREAM_RESPONSE_TOO_LARGE', async () => {
      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET },
        rawBody: createValidPiBody(),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET, VERCEL_REGION: 'gru1' },
        fetchImpl: async () =>
          new Response('small', {
            status: 200,
            headers: { 'content-length': String(RELAY_MAX_RESPONSE_BYTES + 1) },
          }),
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 200);
      assert.equal(result.body.ok, false);
      if (!result.body.ok && result.body.failureOrigin === RELAY_FAILURE_ORIGINS.SEFAZ) {
        assert.equal(result.body.errorCode, RELAY_UPSTREAM_ERROR_CODES.UPSTREAM_RESPONSE_TOO_LARGE);
      } else {
        assert.fail('Expected sefaz failure envelope');
      }
    });

    it('aborts streaming response > 1 MiB without Content-Length and maps to UPSTREAM_RESPONSE_TOO_LARGE', async () => {
      let streamCancelled = false;
      let chunksPulled = 0;

      const oversizedStream = new ReadableStream<Uint8Array>({
        pull(controller) {
          chunksPulled += 1;
          controller.enqueue(new Uint8Array(600_000));
        },
        cancel() {
          streamCancelled = true;
        },
      });

      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET },
        rawBody: createValidPiBody(),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET, VERCEL_REGION: 'gru1' },
        fetchImpl: async () =>
          new Response(oversizedStream, {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        logger: () => undefined,
      });

      assert.equal(streamCancelled, true);
      assert.ok(chunksPulled <= 3, `Expected stream to stop early, pulled ${chunksPulled} chunks`);
      assert.equal(result.statusCode, 200);
      assert.equal(result.body.ok, false);
      if (!result.body.ok && result.body.failureOrigin === RELAY_FAILURE_ORIGINS.SEFAZ) {
        assert.equal(result.body.errorCode, RELAY_UPSTREAM_ERROR_CODES.UPSTREAM_RESPONSE_TOO_LARGE);
      } else {
        assert.fail('Expected sefaz failure envelope');
      }
    });

    it('maps fetch TypeError to UPSTREAM_NETWORK_ERROR', async () => {
      const result = await handleRelayRequest({
        method: 'POST',
        headers: { 'x-relay-secret': VALID_SECRET },
        rawBody: createValidCeV3Body(),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET, VERCEL_REGION: 'gru1' },
        fetchImpl: async () => {
          throw new TypeError('fetch failed');
        },
        logger: () => undefined,
      });

      assert.equal(result.statusCode, 200);
      assert.equal(result.body.ok, false);
      if (!result.body.ok && result.body.failureOrigin === RELAY_FAILURE_ORIGINS.SEFAZ) {
        assert.equal(result.body.errorCode, RELAY_UPSTREAM_ERROR_CODES.UPSTREAM_NETWORK_ERROR);
      } else {
        assert.fail('Expected sefaz failure envelope');
      }
    });
  });

  describe('health endpoint', () => {
    it('returns 200 with supportedUfs and VERCEL_REGION or local fallback', () => {
      const gru1 = handleHealthRequest({ VERCEL_REGION: 'gru1' });
      assert.equal(gru1.statusCode, 200);
      assert.deepEqual(gru1.body, {
        ok: true,
        service: RELAY_SERVICE_NAME,
        protocolVersion: RELAY_PROTOCOL_VERSION,
        region: 'gru1',
        supportedUfs: [...RELAY_SUPPORTED_UFS],
      });

      const local = handleHealthRequest({});
      assert.equal(local.statusCode, 200);
      assert.deepEqual(local.body, {
        ok: true,
        service: RELAY_SERVICE_NAME,
        protocolVersion: RELAY_PROTOCOL_VERSION,
        region: 'local',
        supportedUfs: [...RELAY_SUPPORTED_UFS],
      });
    });

    it('returns 405 RELAY_METHOD_NOT_ALLOWED for non-GET/HEAD health requests', () => {
      const res = handleHealthRequest({}, 'POST');
      assert.equal(res.statusCode, 405);
      assert.deepEqual(res.body, {
        protocolVersion: RELAY_PROTOCOL_VERSION,
        ok: false,
        failureOrigin: RELAY_FAILURE_ORIGINS.RELAY,
        errorCode: RELAY_ERROR_CODES.RELAY_METHOD_NOT_ALLOWED,
      });
    });
  });

  describe('Zero-PII structured logging', () => {
    it('emits only allowed structured fields and never logs accessKey, secret, or body', async () => {
      const logs: string[] = [];
      const sensitiveBody = '{"consumidor":"JOAO SILVA 12345678901"}';

      await handleRelayRequest({
        method: 'POST',
        headers: {
          'x-relay-secret': VALID_SECRET,
          'x-request-id': 'corr-id-123',
        },
        rawBody: createValidCeV2Body({
          dia_emissao: '15',
          valor_total: '31.41',
          dig_val: 'SENSITIVE_DIG_VAL',
        }),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET, VERCEL_REGION: 'gru1' },
        fetchImpl: async () =>
          new Response(sensitiveBody, {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        logger: line => logs.push(line),
      });

      await handleRelayRequest({
        method: 'POST',
        headers: {
          'x-relay-secret': VALID_SECRET,
          'x-request-id': 'bad\nrequest\tid',
        },
        rawBody: createValidPiBody(),
        env: { FISCAL_NOTES_BR_RELAY_SECRET: VALID_SECRET, VERCEL_REGION: 'gru1' },
        fetchImpl: async () => {
          throw new TypeError('network down');
        },
        logger: line => logs.push(line),
      });

      assert.equal(logs.length, 2);

      const allowedKeys = new Set([
        'event',
        'requestId',
        'uf',
        'operation',
        'upstreamStatus',
        'errorCode',
        'durationMs',
        'region',
      ]);

      for (const line of logs) {
        assert.equal(line.includes(VALID_SECRET), false);
        assert.equal(line.includes(CE_ACCESS_KEY), false);
        assert.equal(line.includes(PI_ACCESS_KEY), false);
        assert.equal(line.includes('ABCDEF123456'), false);
        assert.equal(line.includes('SENSITIVE_DIG_VAL'), false);
        assert.equal(line.includes('JOAO SILVA'), false);
        assert.equal(line.includes('12345678901'), false);

        const parsed = JSON.parse(line) as Record<string, unknown>;
        for (const key of Object.keys(parsed)) {
          assert.equal(allowedKeys.has(key), true, `Unexpected log field: ${key}`);
        }
      }

      const first = JSON.parse(logs[0] ?? '{}') as Record<string, unknown>;
      assert.equal(first.event, RELAY_LOG_EVENTS.RELAY_REQUEST_COMPLETED);
      assert.equal(first.requestId, 'corr-id-123');
      assert.equal(first.uf, '23');
      assert.equal(first.operation, RELAY_OPERATIONS.QRCODE_V2);
      assert.equal(first.upstreamStatus, 200);
      assert.equal(first.region, 'gru1');

      const second = JSON.parse(logs[1] ?? '{}') as Record<string, unknown>;
      assert.equal(second.event, RELAY_LOG_EVENTS.RELAY_UPSTREAM_FAILED);
      assert.notEqual(second.requestId, 'bad\nrequest\tid');
      assert.equal(second.uf, '22');
      assert.equal(second.operation, RELAY_OPERATIONS.KEY_LOOKUP);
      assert.equal(second.errorCode, RELAY_UPSTREAM_ERROR_CODES.UPSTREAM_NETWORK_ERROR);
    });
  });

  describe('Vercel adapters', () => {
    function createMockRes(): {
      res: ServerResponse;
      getStatus: () => number;
      getHeaders: () => Record<string, string>;
      getBody: () => string;
    } {
      let status = 0;
      const headers: Record<string, string> = {};
      let body = '';

      const res = {
        set statusCode(code: number) {
          status = code;
        },
        get statusCode() {
          return status;
        },
        setHeader(name: string, value: string) {
          headers[name.toLowerCase()] = value;
          return res;
        },
        end(chunk?: unknown) {
          if (typeof chunk === 'string' || Buffer.isBuffer(chunk)) {
            body += chunk.toString();
          }
          return res;
        },
      } as unknown as ServerResponse;

      return {
        res,
        getStatus: () => status,
        getHeaders: () => headers,
        getBody: () => body,
      };
    }

    it('serves GET /api/v1/health via Vercel adapter', async () => {
      const req = { method: 'GET', headers: {} } as unknown as IncomingMessage;
      const mock = createMockRes();

      await healthAdapter(req, mock.res);

      assert.equal(mock.getStatus(), 200);
      const parsed = JSON.parse(mock.getBody()) as Record<string, unknown>;
      assert.equal(parsed.ok, true);
      assert.equal(parsed.service, RELAY_SERVICE_NAME);
      assert.deepEqual(parsed.supportedUfs, [...RELAY_SUPPORTED_UFS]);
    });

    it('rejects oversized stream with 413 via Vercel relay adapter', async () => {
      const prevSecret = process.env.FISCAL_NOTES_BR_RELAY_SECRET;
      process.env.FISCAL_NOTES_BR_RELAY_SECRET = VALID_SECRET;

      try {
        const stream = new PassThrough();
        const req = Object.assign(stream, {
          method: 'POST',
          headers: {
            'x-relay-secret': VALID_SECRET,
          },
        }) as unknown as IncomingMessage;
        const mock = createMockRes();

        stream.end(Buffer.alloc(RELAY_MAX_REQUEST_BYTES + 10, 0x61));
        await relayAdapter(req, mock.res);

        assert.equal(mock.getStatus(), 413);
        const parsed = JSON.parse(mock.getBody()) as Record<string, unknown>;
        assert.equal(parsed.errorCode, RELAY_ERROR_CODES.RELAY_PAYLOAD_TOO_LARGE);
      } finally {
        if (prevSecret === undefined) {
          delete process.env.FISCAL_NOTES_BR_RELAY_SECRET;
        } else {
          process.env.FISCAL_NOTES_BR_RELAY_SECRET = prevSecret;
        }
      }
    });

    it('returns 400 RELAY_INVALID_REQUEST when Vercel req.body getter throws on malformed JSON', async () => {
      const prevSecret = process.env.FISCAL_NOTES_BR_RELAY_SECRET;
      process.env.FISCAL_NOTES_BR_RELAY_SECRET = VALID_SECRET;

      try {
        const req = {
          method: 'POST',
          readableEnded: true,
          headers: {
            'content-type': 'application/json',
            'x-relay-secret': VALID_SECRET,
          },
          get body() {
            throw new SyntaxError('Invalid JSON');
          },
        } as unknown as IncomingMessage;
        const mock = createMockRes();

        await relayAdapter(req, mock.res);

        assert.equal(mock.getStatus(), 400);
        const parsed = JSON.parse(mock.getBody()) as Record<string, unknown>;
        assert.equal(parsed.errorCode, RELAY_ERROR_CODES.RELAY_INVALID_REQUEST);
      } finally {
        if (prevSecret === undefined) {
          delete process.env.FISCAL_NOTES_BR_RELAY_SECRET;
        } else {
          process.env.FISCAL_NOTES_BR_RELAY_SECRET = prevSecret;
        }
      }
    });
  });
});
