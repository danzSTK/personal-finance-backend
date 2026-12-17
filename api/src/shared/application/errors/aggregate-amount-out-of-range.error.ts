import { ApplicationError } from '@/shared/application/errors/application-error';

export const AGGREGATE_AMOUNT_OUT_OF_RANGE_CODE = 'AGGREGATE_AMOUNT_OUT_OF_RANGE';

/** Soma agregada (saldo, resumo ou orçamento) fora da faixa de inteiro seguro em centavos. */
export class AggregateAmountOutOfRangeError extends ApplicationError {
  readonly code = AGGREGATE_AMOUNT_OUT_OF_RANGE_CODE;

  constructor(message = 'Aggregated monetary amount exceeds the supported range.') {
    super(message);
  }
}
