import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { PlatformErrorResponseDto } from '@/common/dto/platform-error.response.dto';
import { ArchiveCategoryUseCase } from '@/modules/categories/application/use-cases/archive-category/archive-category.use-case';
import { CreateCategoryUseCase } from '@/modules/categories/application/use-cases/create-category/create-category.use-case';
import { DeleteCategoryWithMergeUseCase } from '@/modules/categories/application/use-cases/delete-category-with-merge/delete-category-with-merge.use-case';
import { DeleteCategoryUseCase } from '@/modules/categories/application/use-cases/delete-category/delete-category.use-case';
import { GetCategoryMetadataUseCase } from '@/modules/categories/application/use-cases/get-category-metadata/get-category-metadata.use-case';
import { GetCategoryUseCase } from '@/modules/categories/application/use-cases/get-category/get-category.use-case';
import { ListCategoriesUseCase } from '@/modules/categories/application/use-cases/list-categories/list-categories.use-case';
import { UnarchiveCategoryUseCase } from '@/modules/categories/application/use-cases/unarchive-category/unarchive-category.use-case';
import { UpdateCategoryUseCase } from '@/modules/categories/application/use-cases/update-category/update-category.use-case';
import { CategoryMetadataResponseDto } from '@/modules/categories/presentation/dto/category-metadata.response.dto';
import {
  CategoryResponseDto,
  CategoryTreeItemResponseDto,
  type GetCategoryResponseDto,
  toGetCategoryResponseDto,
} from '@/modules/categories/presentation/dto/category.response.dto';
import { CreateCategoryDto } from '@/modules/categories/presentation/dto/create-category.dto';
import { DeleteCategoryWithMergeDto } from '@/modules/categories/presentation/dto/delete-category-with-merge.dto';
import { GetCategoryQueryDto } from '@/modules/categories/presentation/dto/get-category.query.dto';
import { ListCategoriesQueryDto } from '@/modules/categories/presentation/dto/list-categories.query.dto';
import { ListCategoriesResponseDto } from '@/modules/categories/presentation/dto/list-categories.response.dto';
import { UpdateCategoryDto } from '@/modules/categories/presentation/dto/update-category.dto';
import { User } from '@/modules/users/domain/entities/user.entity';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiExtraModels,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';

@ApiTags('categories')
@Controller('categories')
export class CategoriesController {
  constructor(
    private readonly createCategoryUseCase: CreateCategoryUseCase,
    private readonly listCategoriesUseCase: ListCategoriesUseCase,
    private readonly getCategoryUseCase: GetCategoryUseCase,
    private readonly updateCategoryUseCase: UpdateCategoryUseCase,
    private readonly archiveCategoryUseCase: ArchiveCategoryUseCase,
    private readonly unarchiveCategoryUseCase: UnarchiveCategoryUseCase,
    private readonly deleteCategoryUseCase: DeleteCategoryUseCase,
    private readonly deleteCategoryWithMergeUseCase: DeleteCategoryWithMergeUseCase,
    private readonly getCategoryMetadataUseCase: GetCategoryMetadataUseCase,
  ) {}

  @Post()
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Criar categoria ou subcategoria',
    description:
      'Cria uma categoria raiz ou subcategoria (quando parentId é informado). Tipos técnicos como TRANSFER e ADJUSTMENT são reservados ao sistema.',
  })
  @ApiResponse({ status: 201, description: 'Categoria criada com sucesso', type: CategoryResponseDto })
  @ApiBadRequestResponse({
    description: 'Body inválido, tipo ausente para categoria raiz ou tipo técnico enviado para criação manual',
    type: PlatformErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Categoria pai não encontrada ou não gerenciável pelo usuário (CATEGORY_PARENT_NOT_FOUND)',
    type: PlatformErrorResponseDto,
  })
  @ApiConflictResponse({
    description:
      'Pai arquivado, profundidade acima de 2 níveis, tipo divergente do pai ou nome canônico duplicado no escopo ativo',
    type: PlatformErrorResponseDto,
  })
  async create(@CurrentUser() user: User, @Body() body: CreateCategoryDto): Promise<CategoryResponseDto> {
    const category = await this.createCategoryUseCase.execute({
      userId: user.id,
      parentId: body.parentId,
      displayName: body.displayName,
      type: body.type,
      description: body.description,
      colorToken: body.colorToken,
      iconKey: body.iconKey,
      includeInReports: body.includeInReports,
      sortOrder: body.sortOrder,
    });

    return CategoryResponseDto.fromDomain(category);
  }

  @Get('metadata')
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Obter catálogo visual de categorias',
    description:
      'Retorna os tokens oficiais de ícones e cores aceitos pelo backend para criação e edição de categorias.',
  })
  @ApiOkResponse({ description: 'Catálogo visual de categorias', type: CategoryMetadataResponseDto })
  getMetadata(): CategoryMetadataResponseDto {
    return CategoryMetadataResponseDto.fromUseCaseOutput(this.getCategoryMetadataUseCase.execute());
  }

  @Get()
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Listar categorias gerenciáveis em árvore',
    description:
      'Lista categorias raiz paginadas com suas subcategorias em children[]. Categorias sistêmicas e técnicas não aparecem nesta rota.',
  })
  @ApiOkResponse({
    description: 'Lista paginada de categorias raiz com subcategorias',
    type: ListCategoriesResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Parâmetros de paginação, busca ou tipo inválidos',
    type: PlatformErrorResponseDto,
  })
  async list(@CurrentUser() user: User, @Query() query: ListCategoriesQueryDto): Promise<ListCategoriesResponseDto> {
    const output = await this.listCategoriesUseCase.execute({
      userId: user.id,
      includeArchived: query.includeArchived,
      type: query.type,
      search: query.search,
      page: query.page,
      limit: query.limit,
    });

    return ListCategoriesResponseDto.fromUseCaseOutput(output);
  }

  @Get(':id')
  @ApiCookieAuth('accessToken')
  @ApiExtraModels(CategoryTreeItemResponseDto, CategoryResponseDto)
  @ApiOperation({
    summary: 'Buscar categoria por id',
    description:
      'Retorna uma categoria gerenciável do usuário. Quando for categoria raiz, inclui children[]; quando for subcategoria, omite children. Categorias sistêmicas ou técnicas retornam 404.',
  })
  @ApiParam({ name: 'id', description: 'ID da categoria', format: 'uuid' })
  @ApiOkResponse({
    description:
      'Categoria encontrada (category.tree_item para raiz com children[] ou category.item para subcategoria)',
    schema: {
      oneOf: [{ $ref: getSchemaPath(CategoryTreeItemResponseDto) }, { $ref: getSchemaPath(CategoryResponseDto) }],
    },
  })
  @ApiNotFoundResponse({
    description: 'Categoria não encontrada ou não gerenciável pelo usuário',
    type: PlatformErrorResponseDto,
  })
  async getById(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) categoryId: string,
    @Query() query: GetCategoryQueryDto,
  ): Promise<GetCategoryResponseDto> {
    const output = await this.getCategoryUseCase.execute({
      userId: user.id,
      categoryId,
      includeArchived: query.includeArchived,
    });

    return toGetCategoryResponseDto(output);
  }

  @Patch(':id')
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Atualizar categoria',
    description:
      'Atualiza campos editáveis e/ou reorganiza parentId (mover subcategoria, promover para raiz ou rebaixar raiz sem filhas) de uma categoria ativa gerenciável.',
  })
  @ApiParam({ name: 'id', description: 'ID da categoria', format: 'uuid' })
  @ApiOkResponse({ description: 'Categoria atualizada com sucesso', type: CategoryResponseDto })
  @ApiBadRequestResponse({
    description: 'Body inválido ou auto-referência de parentId',
    type: PlatformErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Categoria ou categoria pai não encontrada (CATEGORY_NOT_FOUND ou CATEGORY_PARENT_NOT_FOUND)',
    type: PlatformErrorResponseDto,
  })
  @ApiConflictResponse({
    description:
      'Categoria não editável, atualização vazia, pai arquivado, tipo incompatível, violação de profundidade ou nome duplicado no escopo',
    type: PlatformErrorResponseDto,
  })
  async update(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) categoryId: string,
    @Body() body: UpdateCategoryDto,
  ): Promise<CategoryResponseDto> {
    const category = await this.updateCategoryUseCase.execute({
      userId: user.id,
      categoryId,
      patch: body,
    });

    return CategoryResponseDto.fromDomain(category);
  }

  @Patch(':id/archive')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Arquivar categoria',
    description:
      'Arquiva uma categoria gerenciável. Categorias sistêmicas, técnicas ou categorias raiz com subcategorias ativas não podem ser arquivadas.',
  })
  @ApiParam({ name: 'id', description: 'ID da categoria', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Categoria arquivada com sucesso' })
  @ApiNotFoundResponse({ description: 'Categoria não encontrada', type: PlatformErrorResponseDto })
  @ApiConflictResponse({
    description: 'Categoria não gerenciável ou possui subcategorias ativas (CATEGORY_HAS_ACTIVE_SUBCATEGORIES)',
    type: PlatformErrorResponseDto,
  })
  async archive(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) categoryId: string): Promise<void> {
    await this.archiveCategoryUseCase.execute({
      userId: user.id,
      categoryId,
    });
  }

  @Patch(':id/unarchive')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Desarquivar categoria',
    description:
      'Desarquiva uma categoria gerenciável. Falha se a categoria pai estiver arquivada ou se já existir categoria ativa com mesmo nome canônico no escopo.',
  })
  @ApiParam({ name: 'id', description: 'ID da categoria', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Categoria desarquivada com sucesso' })
  @ApiNotFoundResponse({
    description: 'Categoria ou categoria pai não encontrada',
    type: PlatformErrorResponseDto,
  })
  @ApiConflictResponse({
    description:
      'Categoria não gerenciável, categoria pai arquivada (CATEGORY_PARENT_ARCHIVED) ou nome duplicado ao reativar',
    type: PlatformErrorResponseDto,
  })
  async unarchive(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) categoryId: string): Promise<void> {
    await this.unarchiveCategoryUseCase.execute({
      userId: user.id,
      categoryId,
    });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Deletar categoria sem transações e sem subcategorias',
    description:
      'Remove fisicamente uma categoria gerenciável apenas quando ela não possui subcategorias (ativas ou arquivadas) nem transações vinculadas.',
  })
  @ApiParam({ name: 'id', description: 'ID da categoria', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Categoria deletada com sucesso' })
  @ApiNotFoundResponse({ description: 'Categoria não encontrada', type: PlatformErrorResponseDto })
  @ApiConflictResponse({
    description:
      'Categoria não gerenciável, possui subcategorias vinculadas (CATEGORY_HAS_SUBCATEGORIES) ou possui transações vinculadas',
    type: PlatformErrorResponseDto,
  })
  async delete(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) categoryId: string): Promise<void> {
    await this.deleteCategoryUseCase.execute({
      userId: user.id,
      categoryId,
    });
  }

  @Post(':id/delete-with-merge')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Mover transações para outra categoria e deletar a categoria atual',
    description:
      'Move todas as transações da categoria origem para uma categoria destino compatível (raiz ou subcategoria ativa de mesmo tipo) e remove a origem em uma transação atômica. Categorias raiz com subcategorias não podem ser removidas por merge.',
  })
  @ApiParam({ name: 'id', description: 'ID da categoria origem', format: 'uuid' })
  @ApiBody({ type: DeleteCategoryWithMergeDto })
  @ApiNoContentResponse({ description: 'Transações movidas e categoria deletada com sucesso' })
  @ApiBadRequestResponse({ description: 'Body inválido', type: PlatformErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Categoria origem não encontrada', type: PlatformErrorResponseDto })
  @ApiConflictResponse({
    description:
      'Categoria origem possui subcategorias (CATEGORY_HAS_SUBCATEGORIES) ou destino inválido, arquivado, incompatível ou igual à origem',
    type: PlatformErrorResponseDto,
  })
  async deleteWithMerge(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) categoryId: string,
    @Body() body: DeleteCategoryWithMergeDto,
  ): Promise<void> {
    await this.deleteCategoryWithMergeUseCase.execute({
      userId: user.id,
      categoryId,
      targetCategoryId: body.targetCategoryId,
    });
  }
}
