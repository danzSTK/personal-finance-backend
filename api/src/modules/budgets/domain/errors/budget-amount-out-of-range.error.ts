import { DomainError } from '@/shared/domain';

export const BUDGET_AMOUNT_OUT_OF_RANGE_CODE = 'BUDGET_AMOUNT_OUT_OF_RANGE';

/**
 * Resultado de aritmética de centavos fora da faixa de inteiro seguro. Erro de domínio interno:
 * a camada de aplicação o traduz para `AggregateAmountOutOfRangeError` (`422`) nas leituras agregadas.
 */
export class BudgetAmountOutOfRangeError extends DomainError {
  readonly code = BUDGET_AMOUNT_OUT_OF_RANGE_CODE;

  constructor(message = 'Budget amount exceeded safe integer range.') {
    super(message);
  }
}
