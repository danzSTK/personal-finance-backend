import { BUDGET_YEAR_MONTH_REGEX } from '@/common/models/constants';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches } from 'class-validator';

export class GetBudgetsQueryDto {
  @ApiPropertyOptional({
    example: '2026-12',
    pattern: BUDGET_YEAR_MONTH_REGEX.source,
    description:
      'Competência mensal consultada no formato YYYY-MM (ex.: "2026-12"). Quando omitida, o backend resolve automaticamente o mês corrente usando o fuso horário configurado no perfil do usuário (users.timezone).',
  })
  @IsOptional()
  @IsString()
  @Matches(BUDGET_YEAR_MONTH_REGEX, {
    message: 'yearMonth deve estar no formato YYYY-MM com ano entre 1000 e 9999 e mês entre 01 e 12.',
  })
  yearMonth?: string;
}
