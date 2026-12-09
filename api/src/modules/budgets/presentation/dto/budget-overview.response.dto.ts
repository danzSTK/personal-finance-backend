import { RESPONSE_OBJECT_TYPES, SUPPORTED_USER_TIMEZONES, type SupportedUserTimezone } from '@/common/models/constants';
import { ColorToken, IconKey } from '@/common/models/enums';
import { GetBudgetsOverviewUseCaseOutput } from '@/modules/budgets/application/use-cases/get-budgets-overview/get-budgets-overview.dto';
import { BudgetPacingStatus, BudgetPeriodType } from '@/modules/budgets/domain/enums';
import { ApiExtraModels, ApiProperty, getSchemaPath } from '@nestjs/swagger';

export class BudgetCalendarDto {
  @ApiProperty({
    enum: [...SUPPORTED_USER_TIMEZONES],
    example: 'America/Sao_Paulo',
    description:
      'Identificador IANA do fuso horário do usuário usado para determinar a data civil atual ("hoje") e a competência corrente.',
  })
  timezone!: SupportedUserTimezone;

  @ApiProperty({
    format: 'date',
    example: '2026-12-03',
    description: 'Data civil atual ("hoje") no formato YYYY-MM-DD convertida para o fuso horário do usuário.',
  })
  referenceDate!: string;

  @ApiProperty({
    type: 'integer',
    example: 31,
    description: 'Quantidade exata de dias do mês consultado no calendário gregoriano (28, 29, 30 ou 31).',
  })
  daysInMonth!: number;

  @ApiProperty({
    type: 'integer',
    example: 3,
    description:
      'Dia de referência dentro da competência: dia atual do mês em CURRENT (1..daysInMonth), daysInMonth em PAST e 0 em FUTURE.',
  })
  dayOfMonth!: number;

  @ApiProperty({
    type: 'integer',
    example: 29,
    description:
      'Dias restantes da competência incluindo o dia atual: (daysInMonth - dayOfMonth + 1) em CURRENT (>= 1), ou 0 em PAST e FUTURE.',
  })
  remainingDays!: number;

  @ApiProperty({
    example: 0.0968,
    description:
      'Fração de tempo decorrido do mês (dayOfMonth / daysInMonth) arredondada para 4 casas decimais apenas para exibição. A classificação de Pacing usa aritmética exata com BigInt, nunca este valor arredondado.',
  })
  timeElapsedRatio!: number;
}

export class BudgetSummaryCurrentDto {
  @ApiProperty({
    example: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT,
    description: 'Discriminador do resumo para competência atual (CURRENT).',
  })
  object!: typeof RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT;

  @ApiProperty({
    type: 'integer',
    example: 150000,
    description:
      'Saldo líquido EFFECTIVE atual em contas operacionais ativas (BANK e CASH com includeInTotal = true), em centavos. Exclui contas INVESTMENT, CREDIT_CARD e arquivadas.',
  })
  operationalBalanceCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 20000,
    description:
      'Saldo EFFECTIVE atual em contas de reserva ativas (INVESTMENT com includeInTotal = true), em centavos. Exibido como dado patrimonial separado; nunca entra no cálculo de safeToSpendCents.',
  })
  reserveBalanceCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 70000,
    description:
      'Soma dos limites planejados (limitCents) considerando apenas os envelopes de topo (raízes orçadas + subcategorias orçadas sem orçamento na categoria pai), em centavos, evitando dupla contagem.',
  })
  totalBudgetedCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 20000,
    description:
      'Soma das despesas EXPENSE com status PENDING até o último dia da competência (date <= monthEnd) em contas operacionais ativas (BANK e CASH com includeInTotal = true), em centavos.',
  })
  pendingExpensesCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 62000,
    description:
      'Soma dos saldos ainda disponíveis (remainingCents) nos envelopes de topo, em centavos. Já desconta despesas EFFECTIVE e PENDING do mês nas categorias orçadas.',
  })
  unspentBudgetsCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 82000,
    description:
      'Total comprometido do mês em centavos, calculado por (pendingExpensesCents + unspentBudgetsCents) sem dupla contagem entre pendências e orçamentos.',
  })
  committedTotalCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 68000,
    description:
      'Saldo Livre de Verdade (Safe-to-Spend) em centavos, calculado por (operationalBalanceCents - committedTotalCents). Pode ser negativo quando os compromissos superam o saldo operacional atual.',
  })
  safeToSpendCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 40000,
    description:
      'Soma das receitas INCOME com status PENDING até o fim do mês (date <= monthEnd) em contas operacionais ativas (BANK e CASH com includeInTotal = true), em centavos. Nunca inflaciona safeToSpendCents.',
  })
  pendingIncomeCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 108000,
    description:
      'Saldo Livre projetado ao final do mês caso todas as receitas pendentes se realizem, em centavos: (safeToSpendCents + pendingIncomeCents).',
  })
  projectedSafeToSpendCents!: number;
}

export class BudgetSummaryPastDto {
  @ApiProperty({
    example: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_PAST,
    description: 'Discriminador do resumo histórico para competência encerrada (PAST).',
  })
  object!: typeof RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_PAST;

  @ApiProperty({
    type: 'integer',
    example: 70000,
    description: 'Soma dos tetos planejados (limitCents) sobre os envelopes de topo na competência, em centavos.',
  })
  totalBudgetedCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 65000,
    description: 'Soma das despesas efetivadas (EFFECTIVE) sobre os envelopes de topo na competência, em centavos.',
  })
  totalSpentEffectiveCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 0,
    description:
      'Soma das despesas que permaneceram pendentes (PENDING) na competência passada sobre os envelopes de topo, em centavos.',
  })
  totalCommittedPendingCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 65000,
    description:
      'Consumo total agregado sobre os envelopes de topo em centavos: (totalSpentEffectiveCents + totalCommittedPendingCents).',
  })
  totalConsumedCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 8000,
    description: 'Soma das sobras (remainingCents) dos envelopes de topo que terminaram dentro do teto, em centavos.',
  })
  totalRemainingCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 3000,
    description: 'Soma dos estouros (exceededCents) dos envelopes de topo que ultrapassaram o teto, em centavos.',
  })
  totalExceededCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 5000,
    description:
      'Variação líquida consolidada da competência em centavos: (totalBudgetedCents - totalConsumedCents). Positivo indica economia líquida; negativo indica estouro líquido.',
  })
  netVarianceCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 3,
    description: 'Quantidade total de orçamentos configurados na competência (categorias raiz + subcategorias).',
  })
  budgetsCount!: number;

  @ApiProperty({
    type: 'integer',
    example: 1,
    description:
      'Quantidade de orçamentos configurados na competência (categorias raiz + subcategorias) que encerraram com status EXCEEDED.',
  })
  exceededBudgetsCount!: number;
}

export class BudgetSummaryFutureDto {
  @ApiProperty({
    example: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_FUTURE,
    description: 'Discriminador do resumo de planejamento para competência futura (FUTURE).',
  })
  object!: typeof RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_FUTURE;

  @ApiProperty({
    type: 'integer',
    example: 70000,
    description: 'Soma dos limites planejados (limitCents) nos envelopes de topo da competência futura, em centavos.',
  })
  totalBudgetedCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 62000,
    description:
      'Saldo ainda disponível (remainingCents) nos envelopes de topo após descontar despesas PENDING já agendadas dentro do mês futuro, em centavos.',
  })
  unspentBudgetsCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 20000,
    description:
      'Soma das despesas EXPENSE com status PENDING em contas operacionais ativas estritamente dentro do mês futuro (date >= monthStart AND date <= monthEnd), em centavos.',
  })
  pendingExpensesCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 82000,
    description:
      'Saída total planejada para o mês futuro em centavos, calculada por (pendingExpensesCents + unspentBudgetsCents) sem dupla contagem.',
  })
  plannedOutflowCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 350000,
    description:
      'Soma das receitas INCOME com status PENDING em contas operacionais ativas estritamente dentro do mês futuro (date >= monthStart AND date <= monthEnd), em centavos.',
  })
  pendingIncomeCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 268000,
    description:
      'Resultado líquido planejado do mês futuro em centavos: (pendingIncomeCents - plannedOutflowCents). Pode ser negativo.',
  })
  plannedBalanceCents!: number;
}

export class BudgetCategoryParentProjectionDto {
  @ApiProperty({
    format: 'uuid',
    example: '5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2',
    description: 'Identificador UUID da categoria pai.',
  })
  id!: string;

  @ApiProperty({
    example: 'Alimentação',
    description: 'Nome de exibição da categoria pai.',
  })
  displayName!: string;

  @ApiProperty({
    enum: ColorToken,
    nullable: true,
    example: ColorToken.ORANGE,
    description: 'Token oficial de cor da categoria pai, ou null se não definido.',
  })
  colorToken!: ColorToken | null;

  @ApiProperty({
    enum: IconKey,
    nullable: true,
    example: IconKey.UTENSILS,
    description: 'Token oficial de ícone da categoria pai, ou null se não definido.',
  })
  iconKey!: IconKey | null;

  @ApiProperty({
    example: false,
    description: 'Indica se a categoria pai está arquivada.',
  })
  isArchived!: boolean;
}

export class BudgetCategoryProjectionDto {
  @ApiProperty({
    format: 'uuid',
    example: 'a2c8e1f0-4b3a-4e2f-9d10-1b2c3d4e5f60',
    description: 'Identificador UUID da categoria vinculada ao orçamento.',
  })
  id!: string;

  @ApiProperty({
    example: 'Energéticos',
    description: 'Nome de exibição da categoria vinculada (incluindo categorias arquivadas).',
  })
  displayName!: string;

  @ApiProperty({
    enum: ColorToken,
    nullable: true,
    example: ColorToken.AMBER,
    description: 'Token oficial de cor da categoria, ou null se não definido.',
  })
  colorToken!: ColorToken | null;

  @ApiProperty({
    enum: IconKey,
    nullable: true,
    example: IconKey.SHOPPING_CART,
    description: 'Token oficial de ícone da categoria, ou null se não definido.',
  })
  iconKey!: IconKey | null;

  @ApiProperty({
    example: false,
    description:
      'Indica se a categoria está arquivada (orçamentos arquivados ficam somente leitura para criação/edição).',
  })
  isArchived!: boolean;

  @ApiProperty({
    type: BudgetCategoryParentProjectionDto,
    nullable: true,
    description: 'Projeção da categoria pai quando o item for uma subcategoria, ou null quando for categoria raiz.',
  })
  parent!: BudgetCategoryParentProjectionDto | null;
}

export class BudgetOverviewItemDto {
  @ApiProperty({
    example: RESPONSE_OBJECT_TYPES.BUDGET_ITEM,
    description: 'Discriminador do item analítico de orçamento.',
  })
  object!: typeof RESPONSE_OBJECT_TYPES.BUDGET_ITEM;

  @ApiProperty({
    format: 'uuid',
    example: '7f9c2b8a-9c5b-4a34-9d5e-2e3f6c9d1b4a',
    description: 'Identificador UUID do orçamento.',
  })
  id!: string;

  @ApiProperty({
    format: 'uuid',
    example: '5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2',
    description: 'Identificador UUID da categoria ou subcategoria orçada.',
  })
  categoryId!: string;

  @ApiProperty({
    example: '2026-12',
    description: 'Competência mensal do orçamento no formato YYYY-MM.',
  })
  yearMonth!: string;

  @ApiProperty({
    type: 'integer',
    example: 50000,
    description: 'Limite máximo (teto) configurado para o orçamento no mês, em centavos.',
  })
  limitCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 12000,
    description:
      'Total de despesas EXPENSE EFFECTIVE na competência (todas as contas), em centavos. Para categorias raiz, soma toda a subárvore (diretas + todas as subcategorias ativas, arquivadas ou sem orçamento).',
  })
  spentEffectiveCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 8000,
    description:
      'Total de despesas EXPENSE PENDING na competência (todas as contas), em centavos. Para categorias raiz, agrega toda a subárvore.',
  })
  committedPendingCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 20000,
    description: 'Consumo total do orçamento em centavos: (spentEffectiveCents + committedPendingCents).',
  })
  consumedTotalCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 30000,
    description: 'Valor restante disponível dentro do teto em centavos: max(0, limitCents - consumedTotalCents).',
  })
  remainingCents!: number;

  @ApiProperty({
    type: 'integer',
    example: 0,
    description: 'Valor excedido acima do teto em centavos: max(0, consumedTotalCents - limitCents).',
  })
  exceededCents!: number;

  @ApiProperty({
    example: 0.4,
    description:
      'Razão de consumo (consumedTotalCents / limitCents) arredondada para 4 casas decimais apenas para exibição.',
  })
  consumedRatio!: number;

  @ApiProperty({
    enum: BudgetPacingStatus,
    example: BudgetPacingStatus.WARNING,
    description:
      'Status de ritmo (Pacing) calculado com aritmética inteira exata em BigInt na precedência: EXCEEDED (> 100%) > LIMIT_REACHED (== 100%) > WARNING (>= 80% ou, em CURRENT, >= 30% e ritmo >= tempo decorrido + 20pp) > ON_TRACK.',
  })
  status!: BudgetPacingStatus;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    example: 1034,
    description:
      'Cota diária sugerida em centavos para CURRENT: floor(remainingCents / remainingDays) (piso conservador que garante nunca estourar o teto). Retorna null para competências PAST e FUTURE.',
  })
  dailyAllowanceCents!: number | null;

  @ApiProperty({
    type: 'integer',
    example: 4,
    description: 'Quantidade total de lançamentos EXPENSE (EFFECTIVE + PENDING) que compõem o consumo do orçamento.',
  })
  transactionCount!: number;

  @ApiProperty({
    type: 'integer',
    example: 5000,
    description:
      'Ticket médio por transação em centavos: round(consumedTotalCents / transactionCount), ou 0 quando transactionCount === 0.',
  })
  averageTicketCents!: number;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    example: 5000,
    description:
      'Para categoria raiz: soma dos limitCents das subcategorias orçadas no mesmo mês (0 se nenhuma). Para subcategoria: null.',
  })
  subcategoriesAllocatedCents!: number | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    example: 45000,
    description:
      'Para categoria raiz: parcela do teto ainda não fatiada em subcategorias (limitCents - subcategoriesAllocatedCents >= 0). Para subcategoria: null.',
  })
  subcategoriesUnallocatedCents!: number | null;

  @ApiProperty({
    type: BudgetCategoryProjectionDto,
    description: 'Projeção mínima da categoria vinculada ao orçamento para renderização imediata na UI.',
  })
  category!: BudgetCategoryProjectionDto;

  @ApiProperty({
    type: () => [BudgetOverviewItemDto],
    description:
      'Lista de subcategorias orçadas aninhadas sob esta categoria raiz (vazia quando não houver subcategorias orçadas ou quando o próprio item for subcategoria).',
  })
  subcategories!: BudgetOverviewItemDto[];

  @ApiProperty({
    format: 'date-time',
    example: '2026-12-01T12:00:00.000Z',
    description: 'Instante UTC (ISO 8601) de criação do orçamento.',
  })
  createdAt!: Date;

  @ApiProperty({
    format: 'date-time',
    example: '2026-12-01T12:00:00.000Z',
    description: 'Instante UTC (ISO 8601) da última atualização do orçamento.',
  })
  updatedAt!: Date;
}

@ApiExtraModels(BudgetSummaryCurrentDto, BudgetSummaryPastDto, BudgetSummaryFutureDto)
export class BudgetOverviewResponseDto {
  @ApiProperty({
    example: RESPONSE_OBJECT_TYPES.BUDGET_OVERVIEW,
    description: 'Discriminador fixo do painel consolidado mensal de orçamentos.',
  })
  object!: typeof RESPONSE_OBJECT_TYPES.BUDGET_OVERVIEW;

  @ApiProperty({
    example: '2026-12',
    description: 'Competência mensal retornada no formato YYYY-MM.',
  })
  yearMonth!: string;

  @ApiProperty({
    enum: BudgetPeriodType,
    example: BudgetPeriodType.CURRENT,
    description:
      'Classificação temporal da competência consultada em relação ao fuso do usuário: CURRENT, PAST ou FUTURE.',
  })
  periodType!: BudgetPeriodType;

  @ApiProperty({
    type: BudgetCalendarDto,
    description: 'Contexto de calendário calculado no fuso horário do usuário para a competência consultada.',
  })
  calendar!: BudgetCalendarDto;

  @ApiProperty({
    description:
      'Resumo consolidado da competência, discriminado por object conforme periodType (budget.summary.current, budget.summary.past ou budget.summary.future).',
    oneOf: [
      { $ref: getSchemaPath(BudgetSummaryCurrentDto) },
      { $ref: getSchemaPath(BudgetSummaryPastDto) },
      { $ref: getSchemaPath(BudgetSummaryFutureDto) },
    ],
    discriminator: {
      propertyName: 'object',
      mapping: {
        [RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT]: getSchemaPath(BudgetSummaryCurrentDto),
        [RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_PAST]: getSchemaPath(BudgetSummaryPastDto),
        [RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_FUTURE]: getSchemaPath(BudgetSummaryFutureDto),
      },
    },
  })
  summary!: BudgetSummaryCurrentDto | BudgetSummaryPastDto | BudgetSummaryFutureDto;

  @ApiProperty({
    type: [BudgetOverviewItemDto],
    description:
      'Árvore de orçamentos da competência. Contém no nível superior todas as categorias raiz orçadas (com suas filhas orçadas em subcategories[]) e também subcategorias orçadas cuja categoria pai não possui orçamento no mês.',
  })
  items!: BudgetOverviewItemDto[];

  static fromUseCaseOutput(output: GetBudgetsOverviewUseCaseOutput): BudgetOverviewResponseDto {
    const dto = new BudgetOverviewResponseDto();
    dto.object = output.object;
    dto.yearMonth = output.yearMonth;
    dto.periodType = output.periodType;
    dto.calendar = output.calendar;
    dto.summary = output.summary;
    dto.items = output.items;
    return dto;
  }
}
