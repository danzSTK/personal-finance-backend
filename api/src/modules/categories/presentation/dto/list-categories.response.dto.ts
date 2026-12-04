import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { ListCategoriesUseCaseOutput } from '@/modules/categories/application/use-cases/list-categories/list-categories.dto';
import { ApiProperty } from '@nestjs/swagger';
import { CategoryTreeItemResponseDto } from './category.response.dto';

class ListCategoriesMetaDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  limit: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty()
  hasNextPage: boolean;

  @ApiProperty()
  hasPreviousPage: boolean;
}

export class ListCategoriesResponseDto {
  @ApiProperty({ example: RESPONSE_OBJECT_TYPES.CATEGORY_LIST })
  object: typeof RESPONSE_OBJECT_TYPES.CATEGORY_LIST;

  @ApiProperty({ type: [CategoryTreeItemResponseDto] })
  data: CategoryTreeItemResponseDto[];

  @ApiProperty({ type: ListCategoriesMetaDto })
  meta: ListCategoriesMetaDto;

  static fromUseCaseOutput(output: ListCategoriesUseCaseOutput): ListCategoriesResponseDto {
    return {
      object: RESPONSE_OBJECT_TYPES.CATEGORY_LIST,
      data: output.items.map(item => CategoryTreeItemResponseDto.fromTreeItem(item)),
      meta: {
        total: output.total,
        page: output.page,
        limit: output.limit,
        totalPages: output.totalPages,
        hasNextPage: output.hasNextPage,
        hasPreviousPage: output.hasPreviousPage,
      },
    };
  }
}
