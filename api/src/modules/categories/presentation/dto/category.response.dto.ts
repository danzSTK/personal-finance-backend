import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { CategoryType, ColorToken, IconKey } from '@/common/models/enums';
import { GetCategoryUseCaseOutput } from '@/modules/categories/application/use-cases/get-category/get-category.dto';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { CategoryTreeItem } from '@/modules/categories/domain/repositories/category.repository.interface';
import { ApiProperty } from '@nestjs/swagger';

export class CategoryBaseResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    description: 'ID da categoria pai quando for subcategoria, ou null para categoria raiz',
  })
  parentId: string | null;

  @ApiProperty({
    description: 'Nome canônico usado para busca e unicidade. Não é o texto exibido ao usuário.',
    example: 'alimentacao',
  })
  name: string;

  @ApiProperty({ description: 'Nome exibido na interface', example: 'Alimentação' })
  displayName: string;

  @ApiProperty({ nullable: true, example: 'Gastos com mercado, restaurantes e delivery' })
  description: string | null;

  @ApiProperty({ enum: CategoryType, example: CategoryType.EXPENSE })
  type: CategoryType;

  @ApiProperty({ enum: ColorToken, nullable: true, example: ColorToken.EMERALD })
  colorToken: ColorToken | null;

  @ApiProperty({ enum: IconKey, nullable: true, example: IconKey.UTENSILS })
  iconKey: IconKey | null;

  @ApiProperty({
    description: 'Indica categoria estrutural do sistema, não apenas categoria criada automaticamente',
    example: false,
  })
  isSystem: boolean;

  @ApiProperty({ description: 'Indica se categorias manuais entram em relatórios agregados', example: true })
  includeInReports: boolean;

  @ApiProperty({ example: false })
  isArchived: boolean;

  @ApiProperty({ format: 'date-time', nullable: true })
  archivedAt: Date | null;

  @ApiProperty({ example: 0 })
  sortOrder: number;

  @ApiProperty({ description: 'Indica se a categoria pode ser editada pelo usuário neste estado', example: true })
  isEditable: boolean;

  @ApiProperty({
    description: 'Indica se a categoria deve aparecer nas telas comuns de gerenciamento',
    example: true,
  })
  isVisibleInManagement: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt: Date;

  protected static fromDomainBase(category: Category): CategoryBaseResponseDto {
    return {
      id: category.id,
      parentId: category.parentId,
      name: category.name,
      displayName: category.displayName,
      description: category.description,
      type: category.type,
      colorToken: category.colorToken,
      iconKey: category.iconKey,
      isSystem: category.isSystem,
      includeInReports: category.includeInReports,
      isArchived: category.isArchived,
      archivedAt: category.archivedAt,
      sortOrder: category.sortOrder,
      isEditable: category.isEditable,
      isVisibleInManagement: category.isVisibleInManagement,
      createdAt: category.createdAt,
      updatedAt: category.updatedAt,
    };
  }
}

export class CategoryResponseDto extends CategoryBaseResponseDto {
  @ApiProperty({ example: RESPONSE_OBJECT_TYPES.CATEGORY_ITEM })
  object: typeof RESPONSE_OBJECT_TYPES.CATEGORY_ITEM;

  static fromDomain(category: Category): CategoryResponseDto {
    return {
      object: RESPONSE_OBJECT_TYPES.CATEGORY_ITEM,
      ...CategoryBaseResponseDto.fromDomainBase(category),
    };
  }
}

export class CategoryTreeItemResponseDto extends CategoryBaseResponseDto {
  @ApiProperty({ example: RESPONSE_OBJECT_TYPES.CATEGORY_TREE_ITEM })
  object: typeof RESPONSE_OBJECT_TYPES.CATEGORY_TREE_ITEM;

  @ApiProperty({
    type: [CategoryResponseDto],
    description: 'Subcategorias vinculadas a esta categoria raiz',
  })
  children: CategoryResponseDto[];

  static fromTreeItem(item: CategoryTreeItem): CategoryTreeItemResponseDto {
    return {
      object: RESPONSE_OBJECT_TYPES.CATEGORY_TREE_ITEM,
      ...CategoryBaseResponseDto.fromDomainBase(item.category),
      children: item.children.map(child => CategoryResponseDto.fromDomain(child)),
    };
  }
}

export type GetCategoryResponseDto = CategoryTreeItemResponseDto | CategoryResponseDto;

export function toGetCategoryResponseDto(output: GetCategoryUseCaseOutput): GetCategoryResponseDto {
  if (output.children !== undefined) {
    return CategoryTreeItemResponseDto.fromTreeItem({
      category: output.category,
      children: output.children,
    });
  }

  return CategoryResponseDto.fromDomain(output.category);
}
