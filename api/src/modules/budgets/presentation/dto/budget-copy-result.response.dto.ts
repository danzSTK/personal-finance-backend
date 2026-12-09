import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { CopyBudgetsUseCaseOutput } from '@/modules/budgets/application/use-cases/copy-budgets/copy-budgets.dto';
import { BudgetCopySkipReason } from '@/modules/budgets/domain/enums';
import { ApiProperty } from '@nestjs/swagger';

export class BudgetCopyCopiedItemDto {
  @ApiProperty({
    format: 'uuid',
    example: '7f9c2b8a-9c5b-4a34-9d5e-2e3f6c9d1b4a',
    description: 'Identificador UUID do novo orçamento criado na competência de destino.',
  })
  id!: string;

  @ApiProperty({
    format: 'uuid',
    example: '5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2',
    description: 'Identificador UUID da categoria copiada.',
  })
  categoryId!: string;

  @ApiProperty({
    example: 'Alimentação',
    description: 'Nome de exibição da categoria copiada.',
  })
  categoryDisplayName!: string;

  @ApiProperty({
    example: '2027-01',
    description: 'Competência mensal de destino onde o orçamento foi gravado (YYYY-MM).',
  })
  yearMonth!: string;

  @ApiProperty({
    type: 'integer',
    example: 50000,
    description: 'Limite máximo copiado em centavos inteiros positivos.',
  })
  limitCents!: number;
}

export class BudgetCopySkippedItemDto {
  @ApiProperty({
    format: 'uuid',
    example: '8a1c3f90-2b4d-4c8e-9a12-3f4e5d6c7b8a',
    description: 'Identificador UUID da categoria cujo orçamento não foi copiado.',
  })
  categoryId!: string;

  @ApiProperty({
    example: 'Mercado',
    description: 'Nome de exibição da categoria ignorada.',
  })
  categoryDisplayName!: string;

  @ApiProperty({
    type: 'integer',
    example: 40000,
    description: 'Limite configurado na competência de origem que não pôde ser copiado, em centavos.',
  })
  limitCents!: number;

  @ApiProperty({
    enum: BudgetCopySkipReason,
    example: BudgetCopySkipReason.PARENT_LIMIT_EXCEEDED,
    description:
      'Motivo estruturado pelo qual o item foi ignorado: ALREADY_EXISTS, ARCHIVED_CATEGORY, PARENT_LIMIT_EXCEEDED ou LIMIT_BELOW_SUBCATEGORIES_SUM.',
  })
  reason!: BudgetCopySkipReason;

  @ApiProperty({
    example: 'A soma das subcategorias ultrapassaria o limite da categoria pai no mês de destino.',
    description: 'Mensagem explicativa em português para exibição ao usuário no relatório de cópia.',
  })
  message!: string;
}

export class BudgetCopyResultResponseDto {
  @ApiProperty({
    example: RESPONSE_OBJECT_TYPES.BUDGET_COPY_RESULT,
    description: 'Discriminador fixo do relatório da operação de cópia de orçamentos entre meses.',
  })
  object!: typeof RESPONSE_OBJECT_TYPES.BUDGET_COPY_RESULT;

  @ApiProperty({
    example: '2026-12',
    description: 'Competência de origem informada na requisição (YYYY-MM).',
  })
  sourceYearMonth!: string;

  @ApiProperty({
    example: '2027-01',
    description: 'Competência de destino informada na requisição (YYYY-MM).',
  })
  targetYearMonth!: string;

  @ApiProperty({
    type: 'integer',
    example: 3,
    description: 'Quantidade total de orçamentos efetivamente criados no mês de destino.',
  })
  copiedCount!: number;

  @ApiProperty({
    type: 'integer',
    example: 2,
    description: 'Quantidade total de orçamentos da origem que foram pulados sem abortar a operação.',
  })
  skippedCount!: number;

  @ApiProperty({
    type: 'integer',
    example: 1,
    description: 'Quantidade de itens pulados porque a categoria já possuía orçamento no mês de destino.',
  })
  skippedExistingCount!: number;

  @ApiProperty({
    type: 'integer',
    example: 0,
    description: 'Quantidade de itens pulados porque a categoria está arquivada.',
  })
  skippedArchivedCount!: number;

  @ApiProperty({
    type: 'integer',
    example: 1,
    description:
      'Quantidade de itens pulados por conflito hierárquico no destino (PARENT_LIMIT_EXCEEDED ou LIMIT_BELOW_SUBCATEGORIES_SUM).',
  })
  skippedConflictCount!: number;

  @ApiProperty({
    type: [BudgetCopyCopiedItemDto],
    description: 'Lista detalhada dos orçamentos criados no mês de destino.',
  })
  copied!: BudgetCopyCopiedItemDto[];

  @ApiProperty({
    type: [BudgetCopySkippedItemDto],
    description: 'Lista detalhada dos orçamentos ignorados na cópia com motivo e mensagem explicativa.',
  })
  skipped!: BudgetCopySkippedItemDto[];

  static fromUseCaseOutput(output: CopyBudgetsUseCaseOutput): BudgetCopyResultResponseDto {
    const dto = new BudgetCopyResultResponseDto();
    dto.object = output.object;
    dto.sourceYearMonth = output.sourceYearMonth;
    dto.targetYearMonth = output.targetYearMonth;
    dto.copiedCount = output.copiedCount;
    dto.skippedCount = output.skippedCount;
    dto.skippedExistingCount = output.skippedExistingCount;
    dto.skippedArchivedCount = output.skippedArchivedCount;
    dto.skippedConflictCount = output.skippedConflictCount;
    dto.copied = output.copied;
    dto.skipped = output.skipped;
    return dto;
  }
}
