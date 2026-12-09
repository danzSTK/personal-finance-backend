import { BUDGET_LIMIT_CENTS_MAX, BUDGET_LIMIT_CENTS_MIN, BUDGET_YEAR_MONTH_REGEX } from '@/common/models/constants';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsString, IsUUID, Matches, Max, Min } from 'class-validator';

export class CreateBudgetDto {
  @ApiProperty({
    format: 'uuid',
    example: '5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2',
    description:
      'Identificador UUID da categoria ou subcategoria alvo do orçamento. Deve ser uma categoria ativa, gerenciável pelo usuário e do tipo EXPENSE.',
  })
  @IsUUID()
  categoryId!: string;

  @ApiProperty({
    example: '2026-12',
    pattern: BUDGET_YEAR_MONTH_REGEX.source,
    description:
      'Competência mensal do orçamento no formato estrito YYYY-MM (ano entre 1000 e 9999, mês entre 01 e 12). Exemplo: "2026-12".',
  })
  @IsString()
  @Matches(BUDGET_YEAR_MONTH_REGEX, {
    message: 'yearMonth deve estar no formato YYYY-MM com ano entre 1000 e 9999 e mês entre 01 e 12.',
  })
  yearMonth!: string;

  @ApiProperty({
    type: 'integer',
    minimum: BUDGET_LIMIT_CENTS_MIN,
    maximum: BUDGET_LIMIT_CENTS_MAX,
    example: 50000,
    description:
      'Valor máximo (teto) planejado para a categoria na competência, em centavos inteiros estritamente positivos (ex.: 50000 representa R$ 500,00). Deve respeitar a invariante hierárquica: soma dos limites das subcategorias <= limite da categoria pai.',
  })
  @Type(() => Number)
  @IsInt()
  @Min(BUDGET_LIMIT_CENTS_MIN)
  @Max(BUDGET_LIMIT_CENTS_MAX)
  limitCents!: number;
}
