import { BUDGET_YEAR_MONTH_REGEX } from '@/common/models/constants';
import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class CopyBudgetsDto {
  @ApiProperty({
    example: '2026-12',
    pattern: BUDGET_YEAR_MONTH_REGEX.source,
    description:
      'Competência mensal de origem no formato YYYY-MM de onde os orçamentos configurados serão lidos (ex.: "2026-12").',
  })
  @IsString()
  @Matches(BUDGET_YEAR_MONTH_REGEX, {
    message: 'sourceYearMonth deve estar no formato YYYY-MM com ano entre 1000 e 9999 e mês entre 01 e 12.',
  })
  sourceYearMonth!: string;

  @ApiProperty({
    example: '2027-01',
    pattern: BUDGET_YEAR_MONTH_REGEX.source,
    description:
      'Competência mensal de destino no formato YYYY-MM para onde os orçamentos elegíveis serão copiados de forma idempotente (deve ser diferente de sourceYearMonth).',
  })
  @IsString()
  @Matches(BUDGET_YEAR_MONTH_REGEX, {
    message: 'targetYearMonth deve estar no formato YYYY-MM com ano entre 1000 e 9999 e mês entre 01 e 12.',
  })
  targetYearMonth!: string;
}
