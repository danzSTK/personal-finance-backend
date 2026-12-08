import { BUDGET_LIMIT_CENTS_MAX, BUDGET_LIMIT_CENTS_MIN } from '@/common/models/constants';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class UpdateBudgetDto {
  @ApiProperty({
    type: 'integer',
    minimum: BUDGET_LIMIT_CENTS_MIN,
    maximum: BUDGET_LIMIT_CENTS_MAX,
    example: 65000,
    description:
      'Novo teto mensal do orçamento em centavos inteiros estritamente positivos (ex.: 65000 representa R$ 650,00). Para categoria pai, não pode ser inferior à soma das subcategorias orçadas no mesmo mês; para subcategoria, a soma com as irmãs não pode exceder o limite da pai.',
  })
  @Type(() => Number)
  @IsInt()
  @Min(BUDGET_LIMIT_CENTS_MIN)
  @Max(BUDGET_LIMIT_CENTS_MAX)
  limitCents!: number;
}
