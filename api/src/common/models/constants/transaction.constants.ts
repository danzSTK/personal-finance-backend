export const TRANSACTION_LIST_DEFAULT_PAGE = 1;
export const TRANSACTION_LIST_DEFAULT_LIMIT = 20;
export const TRANSACTION_LIST_MAX_LIMIT = 100;
/** Limite superior de `page`: com `limit` máximo de 100, o `OFFSET` fica em no máximo 999.900, longe do overflow de `bigint`. */
export const TRANSACTION_LIST_MAX_PAGE = 10_000;
export const TRANSACTION_LIST_SORT_DATE_DESC = 'date:desc';
export const TRANSACTION_LIST_SORT_DATE_ASC = 'date:asc';
export const TRANSACTION_LIST_DEFAULT_SORT = TRANSACTION_LIST_SORT_DATE_DESC;
export const TRANSACTION_LIST_SORT_VALUES = [TRANSACTION_LIST_SORT_DATE_DESC, TRANSACTION_LIST_SORT_DATE_ASC] as const;
export const TRANSACTION_DESCRIPTION_MAX_LENGTH = 500;
export const TRANSACTION_LIST_SEARCH_MAX_LENGTH = 120;
/** Teto por lançamento (R$ 1 bilhão em centavos). Regra de negócio: pode ser revista sem migration; o `CHECK` do banco só garante inteiro positivo seguro. */
export const TRANSACTION_AMOUNT_CENTS_MAX = 100_000_000_000;
/** Teto do volume por conta: `saldo inicial + soma dos lançamentos não excluídos` nunca ultrapassa o maior inteiro seguro. */
export const ACCOUNT_VOLUME_CENTS_MAX = Number.MAX_SAFE_INTEGER;
export const TRANSACTION_TARGET_BALANCE_CENTS_MIN = Number.MIN_SAFE_INTEGER;
export const TRANSACTION_TARGET_BALANCE_CENTS_MAX = Number.MAX_SAFE_INTEGER;
export const TRANSACTION_BALANCE_ADJUSTMENT_DEFAULT_DESCRIPTION = 'Reajuste de saldo';

export type TransactionListSort = (typeof TRANSACTION_LIST_SORT_VALUES)[number];
