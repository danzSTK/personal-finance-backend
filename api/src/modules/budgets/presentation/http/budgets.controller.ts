import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { PlatformErrorResponseDto } from '@/common/dto/platform-error.response.dto';
import { CopyBudgetsUseCase } from '@/modules/budgets/application/use-cases/copy-budgets/copy-budgets.use-case';
import { CreateBudgetUseCase } from '@/modules/budgets/application/use-cases/create-budget/create-budget.use-case';
import { DeleteBudgetUseCase } from '@/modules/budgets/application/use-cases/delete-budget/delete-budget.use-case';
import { GetBudgetsOverviewUseCase } from '@/modules/budgets/application/use-cases/get-budgets-overview/get-budgets-overview.use-case';
import { UpdateBudgetUseCase } from '@/modules/budgets/application/use-cases/update-budget/update-budget.use-case';
import { BudgetCopyResultResponseDto } from '@/modules/budgets/presentation/dto/budget-copy-result.response.dto';
import { BudgetOverviewResponseDto } from '@/modules/budgets/presentation/dto/budget-overview.response.dto';
import { BudgetResponseDto } from '@/modules/budgets/presentation/dto/budget.response.dto';
import { CopyBudgetsDto } from '@/modules/budgets/presentation/dto/copy-budgets.dto';
import { CreateBudgetDto } from '@/modules/budgets/presentation/dto/create-budget.dto';
import { GetBudgetsQueryDto } from '@/modules/budgets/presentation/dto/get-budgets-query.dto';
import { UpdateBudgetDto } from '@/modules/budgets/presentation/dto/update-budget.dto';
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
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

@ApiTags('budgets')
@ApiCookieAuth('accessToken')
@Controller('budgets')
export class BudgetsController {
  constructor(
    private readonly getBudgetsOverviewUseCase: GetBudgetsOverviewUseCase,
    private readonly createBudgetUseCase: CreateBudgetUseCase,
    private readonly updateBudgetUseCase: UpdateBudgetUseCase,
    private readonly deleteBudgetUseCase: DeleteBudgetUseCase,
    private readonly copyBudgetsUseCase: CopyBudgetsUseCase,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Obter painel mensal de orçamentos, pacing e Saldo Livre (Safe-to-Spend)',
    description:
      'Retorna o painel analítico consolidado da competência consultada (ou do mês corrente no fuso horário do usuário quando yearMonth é omitido), incluindo calendário, resumo discriminado (CURRENT, PAST ou FUTURE) e árvore hierárquica de orçamentos com consumo EFFECTIVE + PENDING e classificação de Pacing.',
  })
  @ApiOkResponse({
    description: 'Painel mensal de orçamentos e resumo financeiro retornado com sucesso',
    type: BudgetOverviewResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Parâmetro yearMonth inválido (deve seguir YYYY-MM com ano entre 1000 e 9999)',
    type: PlatformErrorResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sessão ausente, expirada ou inválida',
    type: PlatformErrorResponseDto,
  })
  @ApiForbiddenResponse({
    description: 'E-mail pendente de verificação ou acesso bloqueado pela política de origem',
    type: PlatformErrorResponseDto,
  })
  async getOverview(@CurrentUser() user: User, @Query() query: GetBudgetsQueryDto): Promise<BudgetOverviewResponseDto> {
    const output = await this.getBudgetsOverviewUseCase.execute({
      userId: user.id,
      timezone: user.timezone,
      yearMonth: query.yearMonth,
    });

    return BudgetOverviewResponseDto.fromUseCaseOutput(output);
  }

  @Post()
  @ApiOperation({
    summary: 'Criar orçamento mensal para categoria ou subcategoria',
    description:
      'Cria um orçamento mensal (limitCents > 0) para uma categoria raiz ou subcategoria ativa, gerenciável pelo usuário e de tipo EXPENSE, validando unicidade por (userId, categoryId, yearMonth) e a invariante hierárquica sum(childrenLimits) <= parentLimit.',
  })
  @ApiBody({ type: CreateBudgetDto })
  @ApiCreatedResponse({
    description: 'Orçamento criado com sucesso',
    type: BudgetResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Payload inválido ou violação de invariante de domínio (INVALID_BUDGET)',
    type: PlatformErrorResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sessão ausente, expirada ou inválida',
    type: PlatformErrorResponseDto,
  })
  @ApiForbiddenResponse({
    description: 'E-mail pendente de verificação ou acesso bloqueado pela política de origem',
    type: PlatformErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Categoria informada não encontrada para o usuário autenticado (BUDGET_CATEGORY_NOT_FOUND)',
    type: PlatformErrorResponseDto,
  })
  @ApiConflictResponse({
    description:
      'Orçamento duplicado no mês (BUDGET_ALREADY_EXISTS), categoria não elegível (BUDGET_CATEGORY_INELIGIBLE), categoria arquivada (BUDGET_CATEGORY_ARCHIVED) ou conflito hierárquico (BUDGET_PARENT_LIMIT_EXCEEDED / BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM)',
    type: PlatformErrorResponseDto,
  })
  async create(@CurrentUser() user: User, @Body() body: CreateBudgetDto): Promise<BudgetResponseDto> {
    const budget = await this.createBudgetUseCase.execute({
      userId: user.id,
      categoryId: body.categoryId,
      yearMonth: body.yearMonth,
      limitCents: body.limitCents,
    });

    return BudgetResponseDto.fromEntity(budget);
  }

  @Post('copy')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Copiar orçamentos entre competências de forma idempotente',
    description:
      'Copia os orçamentos de sourceYearMonth para targetYearMonth processando categorias raiz antes das subcategorias e pulando automaticamente itens de categorias arquivadas, já existentes no destino ou com conflito hierárquico, retornando relatório discriminado.',
  })
  @ApiBody({ type: CopyBudgetsDto })
  @ApiOkResponse({
    description: 'Resultado detalhado da cópia idempotente entre meses',
    type: BudgetCopyResultResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Competências inválidas ou iguais (BUDGET_COPY_SAME_MONTH / INVALID_BUDGET)',
    type: PlatformErrorResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sessão ausente, expirada ou inválida',
    type: PlatformErrorResponseDto,
  })
  @ApiForbiddenResponse({
    description: 'E-mail pendente de verificação ou acesso bloqueado pela política de origem',
    type: PlatformErrorResponseDto,
  })
  async copy(@CurrentUser() user: User, @Body() body: CopyBudgetsDto): Promise<BudgetCopyResultResponseDto> {
    const output = await this.copyBudgetsUseCase.execute({
      userId: user.id,
      sourceYearMonth: body.sourceYearMonth,
      targetYearMonth: body.targetYearMonth,
    });

    return BudgetCopyResultResponseDto.fromUseCaseOutput(output);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Atualizar limite de um orçamento mensal',
    description:
      'Atualiza o valor de limitCents de um orçamento existente cuja categoria vinculada ainda esteja ativa e elegível, respeitando sum(childrenLimits) <= parentLimit.',
  })
  @ApiParam({ name: 'id', description: 'Identificador UUID do orçamento', format: 'uuid' })
  @ApiBody({ type: UpdateBudgetDto })
  @ApiOkResponse({
    description: 'Orçamento atualizado com sucesso',
    type: BudgetResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'ID não é UUID válido, body inválido ou limitCents fora do intervalo permitido (INVALID_BUDGET)',
    type: PlatformErrorResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sessão ausente, expirada ou inválida',
    type: PlatformErrorResponseDto,
  })
  @ApiForbiddenResponse({
    description: 'E-mail pendente de verificação ou acesso bloqueado pela política de origem',
    type: PlatformErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Orçamento não encontrado para o usuário autenticado (BUDGET_NOT_FOUND)',
    type: PlatformErrorResponseDto,
  })
  @ApiConflictResponse({
    description:
      'Categoria arquivada (BUDGET_CATEGORY_ARCHIVED), não elegível (BUDGET_CATEGORY_INELIGIBLE) ou violação da invariante hierárquica (BUDGET_PARENT_LIMIT_EXCEEDED / BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM)',
    type: PlatformErrorResponseDto,
  })
  async update(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateBudgetDto,
  ): Promise<BudgetResponseDto> {
    const budget = await this.updateBudgetUseCase.execute({
      userId: user.id,
      budgetId: id,
      limitCents: body.limitCents,
    });

    return BudgetResponseDto.fromEntity(budget);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Excluir orçamento mensal',
    description:
      'Remove fisicamente um orçamento do usuário autenticado. Permitido em qualquer competência (PAST, CURRENT ou FUTURE) e inclusive para categorias arquivadas.',
  })
  @ApiParam({ name: 'id', description: 'Identificador UUID do orçamento', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Orçamento excluído com sucesso' })
  @ApiBadRequestResponse({
    description: 'Identificador informado não é um UUID válido',
    type: PlatformErrorResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sessão ausente, expirada ou inválida',
    type: PlatformErrorResponseDto,
  })
  @ApiForbiddenResponse({
    description: 'E-mail pendente de verificação ou acesso bloqueado pela política de origem',
    type: PlatformErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Orçamento não encontrado para o usuário autenticado (BUDGET_NOT_FOUND)',
    type: PlatformErrorResponseDto,
  })
  async delete(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.deleteBudgetUseCase.execute({
      userId: user.id,
      budgetId: id,
    });
  }
}
