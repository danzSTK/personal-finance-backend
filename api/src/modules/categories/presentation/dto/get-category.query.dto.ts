import { parseBooleanTransformValue } from '@/common/utils/parse-boolean-query-param';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';

export class GetCategoryQueryDto {
  @ApiPropertyOptional({
    description:
      'Para categorias raiz, controla se subcategorias arquivadas entram em children[]. Quando omitido, raízes ativas retornam apenas filhas ativas e raízes arquivadas retornam suas filhas arquivadas.',
    example: false,
  })
  @Transform(parseBooleanTransformValue)
  @IsBoolean()
  @IsOptional()
  includeArchived?: boolean;
}
