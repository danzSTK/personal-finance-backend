import { IsDateOnly } from '@/common/decorators/is-date-only.decorator';
import {
  TRANSACTION_LIST_DEFAULT_LIMIT,
  TRANSACTION_LIST_DEFAULT_PAGE,
  TRANSACTION_LIST_DEFAULT_SORT,
  TRANSACTION_LIST_MAX_LIMIT,
  TRANSACTION_LIST_MAX_PAGE,
  TRANSACTION_LIST_SEARCH_MAX_LENGTH,
  TRANSACTION_LIST_SORT_VALUES,
} from '@/common/models/constants';
import type { TransactionListSort } from '@/common/models/constants';
import { TransactionStatus, TransactionType } from '@/common/models/enums';
import type { DateOnlyString } from '@/common/utils/date-only';
import { parseBooleanTransformValue } from '@/common/utils/parse-boolean-query-param';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, type TransformFnParams, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

function extractRawQueryValue({ obj, key, value }: TransformFnParams): unknown {
  if (obj && typeof obj === 'object' && key in obj) {
    return (obj as Record<string, unknown>)[key];
  }

  return value;
}

function toOptionalTrimmedString(params: TransformFnParams): unknown {
  const rawValue = extractRawQueryValue(params);
  if (typeof rawValue !== 'string') {
    return rawValue;
  }

  const trimmed = rawValue.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

export class ListTransactionsQueryDto {
  @ApiPropertyOptional({ enum: TransactionStatus })
  @IsEnum(TransactionStatus)
  @IsOptional()
  status?: TransactionStatus;

  @ApiPropertyOptional({ enum: TransactionType })
  @IsEnum(TransactionType)
  @IsOptional()
  type?: TransactionType;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsUUID()
  @IsOptional()
  accountId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsUUID()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({
    description:
      'Quando categoryId é informado, controla se transações das subcategorias filhas (ativas e arquivadas) também são incluídas. Padrão: true. Ignorado quando categoryId não é informado.',
    default: true,
    example: true,
  })
  @Transform(parseBooleanTransformValue)
  @IsBoolean()
  @IsOptional()
  includeSubcategories?: boolean;

  @ApiPropertyOptional({ format: 'date', example: '2026-06-01' })
  @IsDateOnly()
  @IsOptional()
  dateFrom?: DateOnlyString;

  @ApiPropertyOptional({ format: 'date', example: '2026-06-30' })
  @IsDateOnly()
  @IsOptional()
  dateTo?: DateOnlyString;

  @ApiPropertyOptional({
    example: 'mercado',
    maxLength: TRANSACTION_LIST_SEARCH_MAX_LENGTH,
    description:
      'Busca textual case-insensitive (contém) na descrição. Aplicada junto com os demais filtros e também ao summary. Texto em branco equivale a não enviar.',
  })
  @Transform(toOptionalTrimmedString)
  @IsString()
  @MaxLength(TRANSACTION_LIST_SEARCH_MAX_LENGTH)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({
    example: TRANSACTION_LIST_DEFAULT_PAGE,
    default: TRANSACTION_LIST_DEFAULT_PAGE,
    minimum: 1,
    maximum: TRANSACTION_LIST_MAX_PAGE,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(TRANSACTION_LIST_MAX_PAGE)
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ example: TRANSACTION_LIST_DEFAULT_LIMIT, default: TRANSACTION_LIST_DEFAULT_LIMIT })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(TRANSACTION_LIST_MAX_LIMIT)
  @IsOptional()
  limit?: number;

  @ApiPropertyOptional({
    enum: TRANSACTION_LIST_SORT_VALUES,
    default: TRANSACTION_LIST_DEFAULT_SORT,
    example: TRANSACTION_LIST_DEFAULT_SORT,
  })
  @IsIn([...TRANSACTION_LIST_SORT_VALUES])
  @IsOptional()
  sort?: TransactionListSort;
}
