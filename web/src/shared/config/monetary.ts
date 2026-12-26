/**
 * Teto de valor monetário aceito pelo backend por lançamento, saldo inicial de conta,
 * importação de NFC-e e diferença (delta) de reajuste de saldo (R$ 1.000.000.000,00).
 */
export const MAX_MONETARY_AMOUNT_CENTS = 100_000_000_000

export const MAX_MONETARY_AMOUNT_ERROR_MESSAGE =
  'O valor máximo por lançamento é R$ 1.000.000.000,00.'

export const MAX_ACCOUNT_INITIAL_BALANCE_ERROR_MESSAGE =
  'O saldo inicial máximo é R$ 1.000.000.000,00.'
