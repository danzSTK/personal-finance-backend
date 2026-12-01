import {
  RELAY_ERROR_CODES,
  RELAY_OPERATIONS,
  RELAY_PROTOCOL_VERSION,
  type RelayOperation,
  type RelaySupportedUf,
  type SefazCeQrV2Payload,
  type SefazCeQrV3Payload,
} from './relay.contract';

export const SEFAZ_CE_QRCODE_V2_URL = 'http://nfce.sefaz.ce.gov.br/nfce/api/notasFiscal/qrcodev2/' as const;
export const SEFAZ_CE_QRCODE_V3_URL = 'http://nfce.sefaz.ce.gov.br/nfce/api/notasFiscal/qrcodev3/' as const;
export const SEFAZ_PI_KEY_LOOKUP_BASE_URL = 'https://www.sefaz.pi.gov.br/nfce/api/consultaInfoChave' as const;

const SEFAZ_CE_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  'User-Agent': 'Danfy-FiscalNotes/1.0',
};

const SEFAZ_PI_HEADERS: Readonly<Record<string, string>> = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'pt-BR,pt;q=0.9',
};

const ACCESS_KEY_REGEX = /^\d{44}$/;

const TOP_LEVEL_KEYS = new Set(['protocolVersion', 'uf', 'operation', 'payload']);
const CE_QRCODE_V2_KEYS = new Set([
  'chave_acesso',
  'versao_qrcode',
  'tipo_ambiente',
  'identificador_csc',
  'codigo_hash',
  'dia_emissao',
  'valor_total',
  'dig_val',
]);
const CE_QRCODE_V3_KEYS = new Set(['chave_acesso', 'versao_qrcode', 'tipo_ambiente']);
const PI_KEY_LOOKUP_KEYS = new Set(['accessKey']);

export interface AllowlistedUpstreamTarget {
  url: string;
  method: 'GET' | 'POST';
  headers: Readonly<Record<string, string>>;
  body?: string;
}

export type AllowlistResolutionResult =
  | {
      ok: true;
      uf: RelaySupportedUf;
      operation: RelayOperation;
      target: AllowlistedUpstreamTarget;
    }
  | {
      ok: false;
      errorCode: typeof RELAY_ERROR_CODES.RELAY_INVALID_REQUEST;
    };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOnlyAllowedKeys(record: Record<string, unknown>, allowedKeys: ReadonlySet<string>): boolean {
  return Object.keys(record).every(key => allowedKeys.has(key));
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidAccessKey(value: unknown): value is string {
  return typeof value === 'string' && ACCESS_KEY_REGEX.test(value);
}

function invalidRequest(): AllowlistResolutionResult {
  return {
    ok: false,
    errorCode: RELAY_ERROR_CODES.RELAY_INVALID_REQUEST,
  };
}

function resolveCeQrV2Target(payload: Record<string, unknown>): AllowlistResolutionResult {
  if (!hasOnlyAllowedKeys(payload, CE_QRCODE_V2_KEYS)) {
    return invalidRequest();
  }

  const {
    chave_acesso,
    versao_qrcode,
    tipo_ambiente,
    identificador_csc,
    codigo_hash,
    dia_emissao,
    valor_total,
    dig_val,
  } = payload;

  if (
    !isValidAccessKey(chave_acesso) ||
    versao_qrcode !== '2' ||
    tipo_ambiente !== '1' ||
    !isNonEmptyString(identificador_csc) ||
    !isNonEmptyString(codigo_hash)
  ) {
    return invalidRequest();
  }

  const hasAnyContingencyField = dia_emissao !== undefined || valor_total !== undefined || dig_val !== undefined;

  if (hasAnyContingencyField) {
    if (!isNonEmptyString(dia_emissao) || !isNonEmptyString(valor_total) || !isNonEmptyString(dig_val)) {
      return invalidRequest();
    }
  }

  const sanitizedPayload: SefazCeQrV2Payload = {
    chave_acesso,
    versao_qrcode: '2',
    tipo_ambiente: '1',
    identificador_csc,
    codigo_hash,
    ...(hasAnyContingencyField
      ? {
          dia_emissao: dia_emissao as string,
          valor_total: valor_total as string,
          dig_val: dig_val as string,
        }
      : {}),
  };

  return {
    ok: true,
    uf: '23',
    operation: RELAY_OPERATIONS.QRCODE_V2,
    target: {
      url: SEFAZ_CE_QRCODE_V2_URL,
      method: 'POST',
      headers: SEFAZ_CE_HEADERS,
      body: JSON.stringify(sanitizedPayload),
    },
  };
}

function resolveCeQrV3Target(payload: Record<string, unknown>): AllowlistResolutionResult {
  if (!hasOnlyAllowedKeys(payload, CE_QRCODE_V3_KEYS)) {
    return invalidRequest();
  }

  const { chave_acesso, versao_qrcode, tipo_ambiente } = payload;

  if (!isValidAccessKey(chave_acesso) || versao_qrcode !== '3' || tipo_ambiente !== '1') {
    return invalidRequest();
  }

  const sanitizedPayload: SefazCeQrV3Payload = {
    chave_acesso,
    versao_qrcode: '3',
    tipo_ambiente: '1',
  };

  return {
    ok: true,
    uf: '23',
    operation: RELAY_OPERATIONS.QRCODE_V3,
    target: {
      url: SEFAZ_CE_QRCODE_V3_URL,
      method: 'POST',
      headers: SEFAZ_CE_HEADERS,
      body: JSON.stringify(sanitizedPayload),
    },
  };
}

function resolvePiKeyLookupTarget(payload: Record<string, unknown>): AllowlistResolutionResult {
  if (!hasOnlyAllowedKeys(payload, PI_KEY_LOOKUP_KEYS)) {
    return invalidRequest();
  }

  const { accessKey } = payload;
  if (!isValidAccessKey(accessKey)) {
    return invalidRequest();
  }

  return {
    ok: true,
    uf: '22',
    operation: RELAY_OPERATIONS.KEY_LOOKUP,
    target: {
      url: `${SEFAZ_PI_KEY_LOOKUP_BASE_URL}?chave=${accessKey}&data=&total=`,
      method: 'GET',
      headers: SEFAZ_PI_HEADERS,
    },
  };
}

export function resolveAllowlistedTarget(input: unknown): AllowlistResolutionResult {
  if (!isPlainObject(input) || !hasOnlyAllowedKeys(input, TOP_LEVEL_KEYS)) {
    return invalidRequest();
  }

  const { protocolVersion, uf, operation, payload } = input;
  if (protocolVersion !== RELAY_PROTOCOL_VERSION || !isPlainObject(payload)) {
    return invalidRequest();
  }

  if (uf === '23' && operation === RELAY_OPERATIONS.QRCODE_V2) {
    return resolveCeQrV2Target(payload);
  }

  if (uf === '23' && operation === RELAY_OPERATIONS.QRCODE_V3) {
    return resolveCeQrV3Target(payload);
  }

  if (uf === '22' && operation === RELAY_OPERATIONS.KEY_LOOKUP) {
    return resolvePiKeyLookupTarget(payload);
  }

  return invalidRequest();
}
