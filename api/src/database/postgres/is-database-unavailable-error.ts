/**
 * Classificador puro de indisponibilidade do PostgreSQL (RA-02/RA-03).
 *
 * Não depende de NestJS nem de TypeORM: lê apenas `code`, `message`, `driverError`,
 * `cause` e `errors` (AggregateError) de qualquer erro recebido.
 */

/** SQLSTATE de classe 08 (conexão), 57P (desligamento/recuperação) e 53300 (sem conexões livres). */
const DATABASE_UNAVAILABLE_SQLSTATES: readonly string[] = [
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '57P01',
  '57P02',
  '57P03',
  '53300',
];

/** Erros de rede do Node ao abrir ou manter o socket com o servidor. */
const DATABASE_UNAVAILABLE_NETWORK_CODES: readonly string[] = [
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
];

/**
 * Mensagens emitidas por `pg` e `pg-pool` (sem `code`) quando a conexão não abre,
 * cai ou a resposta não chega.
 */
const DATABASE_UNAVAILABLE_MESSAGES: readonly string[] = [
  // pg-pool: espera por conexão do pool excedeu `connectionTimeoutMillis`.
  'timeout exceeded when trying to connect',
  // pg-pool: `Connection terminated due to connection timeout` (conexão nova excedeu o limite).
  // pg: `Connection terminated` e `Connection terminated unexpectedly`.
  'Connection terminated',
  // pg: socket não conectou dentro de `connectionTimeoutMillis`.
  'timeout expired',
  // pg: `query_timeout` do cliente expirou sem resposta.
  'Query read timeout',
  // pg: cliente já marcado com erro de conexão.
  'Client has encountered a connection error and is not queryable',
];

/** `statement_timeout` do servidor: consulta lenta, não queda (RA-03). */
const QUERY_CANCELED_SQLSTATE = '57014';

/** Limita a travessia de `driverError`/`cause`/`errors`, inclusive em cadeias cíclicas. */
const MAX_INSPECTED_ERRORS = 20;

const readString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

const isMessageUnavailable = (message: string | undefined): boolean =>
  message !== undefined && DATABASE_UNAVAILABLE_MESSAGES.some(known => message.startsWith(known));

const isCodeUnavailable = (code: string | undefined): boolean =>
  code !== undefined &&
  (DATABASE_UNAVAILABLE_SQLSTATES.includes(code) || DATABASE_UNAVAILABLE_NETWORK_CODES.includes(code));

interface ErrorLike {
  code?: unknown;
  message?: unknown;
  driverError?: unknown;
  cause?: unknown;
  errors?: unknown;
}

export const isDatabaseUnavailableError = (error: unknown): boolean => {
  const pending: unknown[] = [error];
  const visited = new Set<unknown>();
  let inspected = 0;

  while (pending.length > 0 && inspected < MAX_INSPECTED_ERRORS) {
    const current = pending.shift();

    if (typeof current !== 'object' || current === null || visited.has(current)) {
      continue;
    }

    visited.add(current);
    inspected += 1;

    const candidate = current as ErrorLike;
    const code = readString(candidate.code);

    if (code === QUERY_CANCELED_SQLSTATE) {
      return false;
    }

    if (isCodeUnavailable(code) || isMessageUnavailable(readString(candidate.message))) {
      return true;
    }

    pending.push(candidate.driverError, candidate.cause);

    if (Array.isArray(candidate.errors)) {
      pending.push(...(candidate.errors as unknown[]));
    }
  }

  return false;
};
