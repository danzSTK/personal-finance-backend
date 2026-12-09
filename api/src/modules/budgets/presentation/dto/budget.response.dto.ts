import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { ApiProperty } from '@nestjs/swagger';

export class BudgetResponseDto {
  @ApiProperty({
    example: RESPONSE_OBJECT_TYPES.BUDGET_ITEM,
    description: 'Discriminador fixo do contrato de resposta para um item persistido de orçamento.',
  })
  object!: typeof RESPONSE_OBJECT_TYPES.BUDGET_ITEM;

  @ApiProperty({
    format: 'uuid',
    example: '7f9c2b8a-9c5b-4a34-9d5e-2e3f6c9d1b4a',
    description: 'Identificador UUID único do orçamento mensal.',
  })
  id!: string;

  @ApiProperty({
    format: 'uuid',
    example: '5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2',
    description: 'Identificador UUID da categoria ou subcategoria vinculada ao orçamento.',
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
    description:
      'Valor máximo (teto) definido para o orçamento, em centavos inteiros positivos (ex.: 50000 = R$ 500,00).',
  })
  limitCents!: number;

  @ApiProperty({
    format: 'date-time',
    example: '2026-12-01T12:00:00.000Z',
    description: 'Instante UTC (ISO 8601) de criação do registro de orçamento.',
  })
  createdAt!: Date;

  @ApiProperty({
    format: 'date-time',
    example: '2026-12-01T12:00:00.000Z',
    description: 'Instante UTC (ISO 8601) da última atualização do orçamento.',
  })
  updatedAt!: Date;

  static fromEntity(budget: Budget): BudgetResponseDto {
    const dto = new BudgetResponseDto();
    dto.object = RESPONSE_OBJECT_TYPES.BUDGET_ITEM;
    dto.id = budget.id;
    dto.categoryId = budget.categoryId;
    dto.yearMonth = budget.yearMonth;
    dto.limitCents = budget.limitCents;
    dto.createdAt = budget.createdAt;
    dto.updatedAt = budget.updatedAt;
    return dto;
  }
}
