export const RELAY_PROTOCOL_VERSION = 'v1' as const;
export const RELAY_SERVICE_NAME = 'sefaz-relay' as const;

export const RELAY_SECRET_HEADER = 'x-relay-secret' as const;
export const RELAY_REQUEST_ID_HEADER = 'x-request-id' as const;

export const RELAY_SECRET_ENV_VAR = 'FISCAL_NOTES_BR_RELAY_SECRET' as const;
export const RELAY_UPSTREAM_TIMEOUT_ENV_VAR = 'RELAY_UPSTREAM_TIMEOUT_MS' as const;

export const RELAY_MAX_REQUEST_BYTES = 4096;
export const RELAY_MAX_RESPONSE_BYTES = 1_048_576;
export const RELAY_MIN_UPSTREAM_TIMEOUT_MS = 1000;
export const RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS = 6000;
export const RELAY_MAX_UPSTREAM_TIMEOUT_MS = 8000;
export const RELAY_MIN_SECRET_LENGTH = 32;

export const RELAY_SUPPORTED_UFS = ['22', '23'] as const;
export type RelaySupportedUf = (typeof RELAY_SUPPORTED_UFS)[number];

export const RELAY_OPERATIONS = {
  QRCODE_V2: 'qrcode_v2',
  QRCODE_V3: 'qrcode_v3',
  KEY_LOOKUP: 'key_lookup',
} as const;
export type RelayOperation = (typeof RELAY_OPERATIONS)[keyof typeof RELAY_OPERATIONS];

export const RELAY_FAILURE_ORIGINS = {
  SEFAZ: 'sefaz',
  RELAY: 'relay',
} as const;
export type RelayFailureOrigin = (typeof RELAY_FAILURE_ORIGINS)[keyof typeof RELAY_FAILURE_ORIGINS];

export interface SefazCeQrV2Payload {
  chave_acesso: string;
  versao_qrcode: '2';
  tipo_ambiente: '1';
  identificador_csc: string;
  codigo_hash: string;
  dia_emissao?: string;
  valor_total?: string;
  dig_val?: string;
}

export interface SefazCeQrV3Payload {
  chave_acesso: string;
  versao_qrcode: '3';
  tipo_ambiente: '1';
}

export interface SefazPiKeyLookupPayload {
  accessKey: string;
}

export type RelayRequestV1 =
  | {
      protocolVersion: typeof RELAY_PROTOCOL_VERSION;
      uf: '23';
      operation: typeof RELAY_OPERATIONS.QRCODE_V2;
      payload: SefazCeQrV2Payload;
    }
  | {
      protocolVersion: typeof RELAY_PROTOCOL_VERSION;
      uf: '23';
      operation: typeof RELAY_OPERATIONS.QRCODE_V3;
      payload: SefazCeQrV3Payload;
    }
  | {
      protocolVersion: typeof RELAY_PROTOCOL_VERSION;
      uf: '22';
      operation: typeof RELAY_OPERATIONS.KEY_LOOKUP;
      payload: SefazPiKeyLookupPayload;
    };

export const RELAY_UPSTREAM_ERROR_CODES = {
  UPSTREAM_TIMEOUT: 'UPSTREAM_TIMEOUT',
  UPSTREAM_RESPONSE_TOO_LARGE: 'UPSTREAM_RESPONSE_TOO_LARGE',
  UPSTREAM_NETWORK_ERROR: 'UPSTREAM_NETWORK_ERROR',
} as const;
export type RelayUpstreamErrorCode = (typeof RELAY_UPSTREAM_ERROR_CODES)[keyof typeof RELAY_UPSTREAM_ERROR_CODES];

export const RELAY_ERROR_CODES = {
  RELAY_UNAUTHORIZED: 'RELAY_UNAUTHORIZED',
  RELAY_INVALID_REQUEST: 'RELAY_INVALID_REQUEST',
  RELAY_METHOD_NOT_ALLOWED: 'RELAY_METHOD_NOT_ALLOWED',
  RELAY_PAYLOAD_TOO_LARGE: 'RELAY_PAYLOAD_TOO_LARGE',
  RELAY_NOT_CONFIGURED: 'RELAY_NOT_CONFIGURED',
} as const;
export type RelayErrorCode = (typeof RELAY_ERROR_CODES)[keyof typeof RELAY_ERROR_CODES];

export interface RelayUpstreamSuccessResponse {
  protocolVersion: typeof RELAY_PROTOCOL_VERSION;
  ok: true;
  upstreamStatus: number;
  upstreamContentType: string | null;
  body: string;
  durationMs: number;
  region: string;
}

export interface RelayUpstreamErrorResponse {
  protocolVersion: typeof RELAY_PROTOCOL_VERSION;
  ok: false;
  failureOrigin: typeof RELAY_FAILURE_ORIGINS.SEFAZ;
  errorCode: RelayUpstreamErrorCode;
  durationMs: number;
  region: string;
}

export interface RelayFailureResponse {
  protocolVersion: typeof RELAY_PROTOCOL_VERSION;
  ok: false;
  failureOrigin: typeof RELAY_FAILURE_ORIGINS.RELAY;
  errorCode: RelayErrorCode;
}

export type RelayResponse = RelayUpstreamSuccessResponse | RelayUpstreamErrorResponse | RelayFailureResponse;

export interface RelayHealthResponse {
  ok: true;
  service: typeof RELAY_SERVICE_NAME;
  protocolVersion: typeof RELAY_PROTOCOL_VERSION;
  region: string;
  supportedUfs: readonly RelaySupportedUf[];
}

export const RELAY_LOG_EVENTS = {
  RELAY_REQUEST_COMPLETED: 'RELAY_REQUEST_COMPLETED',
  RELAY_UPSTREAM_FAILED: 'RELAY_UPSTREAM_FAILED',
  RELAY_REQUEST_REJECTED: 'RELAY_REQUEST_REJECTED',
} as const;
export type RelayLogEvent = (typeof RELAY_LOG_EVENTS)[keyof typeof RELAY_LOG_EVENTS];

export interface RelayLogEntry {
  event: RelayLogEvent;
  requestId: string;
  uf?: RelaySupportedUf;
  operation?: RelayOperation;
  upstreamStatus?: number;
  errorCode?: RelayUpstreamErrorCode | RelayErrorCode;
  durationMs: number;
  region: string;
}

export type RelayHeadersMap = Record<string, string | string[] | undefined>;
export type RelayEnvMap = Record<string, string | undefined>;
