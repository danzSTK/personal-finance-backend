import { AppExceptionFilter } from '@/common/filters';
import { CATEGORY_LIST_MAX_PAGE, CATEGORY_SORT_ORDER_MAX, TRANSACTION_LIST_MAX_PAGE } from '@/common/models/constants';
import { CategoryType } from '@/common/models/enums';
import { createValidationException } from '@/common/validation';
import { ArchiveAccountUseCase } from '@/modules/accounts/application/use-cases/archive-account/archive-account.use-case';
import { CreateAccountUseCase } from '@/modules/accounts/application/use-cases/create-account/create-account.use-case';
import { GetAccountSummaryUseCase } from '@/modules/accounts/application/use-cases/get-account-summary/get-account-summary.use-case';
import { ListAccountsUseCase } from '@/modules/accounts/application/use-cases/list-accounts/list-accounts.use-case';
import { SetDefaultAccountUseCase } from '@/modules/accounts/application/use-cases/set-default-account/set-default-account.use-case';
import { UnarchiveAccountUseCase } from '@/modules/accounts/application/use-cases/unarchive-account/unarchive-account.use-case';
import { UpdateAccountUseCase } from '@/modules/accounts/application/use-cases/update-account/update-account.use-case';
import { AccountsController } from '@/modules/accounts/presentation/http/accounts.controller';
import { AccountTemplateResponseAssembler } from '@/modules/accounts/presentation/services/account-template-response.assembler';
import { ArchiveCategoryUseCase } from '@/modules/categories/application/use-cases/archive-category/archive-category.use-case';
import { CreateCategoryUseCase } from '@/modules/categories/application/use-cases/create-category/create-category.use-case';
import { DeleteCategoryWithMergeUseCase } from '@/modules/categories/application/use-cases/delete-category-with-merge/delete-category-with-merge.use-case';
import { DeleteCategoryUseCase } from '@/modules/categories/application/use-cases/delete-category/delete-category.use-case';
import { GetCategoryMetadataUseCase } from '@/modules/categories/application/use-cases/get-category-metadata/get-category-metadata.use-case';
import { GetCategoryUseCase } from '@/modules/categories/application/use-cases/get-category/get-category.use-case';
import { ListCategoriesUseCase } from '@/modules/categories/application/use-cases/list-categories/list-categories.use-case';
import { UnarchiveCategoryUseCase } from '@/modules/categories/application/use-cases/unarchive-category/unarchive-category.use-case';
import { UpdateCategoryUseCase } from '@/modules/categories/application/use-cases/update-category/update-category.use-case';
import { CategoriesController } from '@/modules/categories/presentation/http/categories.controller';
import { ConfirmTransactionUseCase } from '@/modules/transactions/application/use-cases/confirm-transaction/confirm-transaction.use-case';
import { CreateBalanceAdjustmentUseCase } from '@/modules/transactions/application/use-cases/create-balance-adjustment/create-balance-adjustment.use-case';
import { CreateTransactionUseCase } from '@/modules/transactions/application/use-cases/create-transaction/create-transaction.use-case';
import { DeleteTransactionUseCase } from '@/modules/transactions/application/use-cases/delete-transaction/delete-transaction.use-case';
import { GetTransactionUseCase } from '@/modules/transactions/application/use-cases/get-transaction/get-transaction.use-case';
import { ListTransactionsUseCase } from '@/modules/transactions/application/use-cases/list-transactions/list-transactions.use-case';
import { UpdateTransactionUseCase } from '@/modules/transactions/application/use-cases/update-transaction/update-transaction.use-case';
import { TransactionsController } from '@/modules/transactions/presentation/http/transactions.controller';
import { User } from '@/modules/users/domain/entities/user.entity';
import { OperationalAlertService } from '@/shared/observability/alerts/operational-alert.service';
import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  INestApplication,
  Type,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

const TEST_BEARER_TOKEN = 'Bearer route-input-limits-e2e-token';
const VALID_UUID = '22222222-2222-4222-a222-222222222222';
const INVALID_ID = 'x';

class TestSessionGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const httpRequest = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: Partial<User>;
    }>();

    if (httpRequest.headers.authorization !== TEST_BEARER_TOKEN) {
      throw new UnauthorizedException('Session is missing or invalid.');
    }

    httpRequest.user = { id: '11111111-1111-4111-a111-111111111111' };
    return true;
  }
}

describe('Route input limits HTTP contract (e2e)', () => {
  let app: INestApplication;
  const notify = jest.fn();

  const useCaseClasses: Type[] = [
    ArchiveAccountUseCase,
    CreateAccountUseCase,
    GetAccountSummaryUseCase,
    ListAccountsUseCase,
    SetDefaultAccountUseCase,
    UnarchiveAccountUseCase,
    UpdateAccountUseCase,
    ArchiveCategoryUseCase,
    CreateCategoryUseCase,
    DeleteCategoryWithMergeUseCase,
    DeleteCategoryUseCase,
    GetCategoryMetadataUseCase,
    GetCategoryUseCase,
    ListCategoriesUseCase,
    UnarchiveCategoryUseCase,
    UpdateCategoryUseCase,
    ConfirmTransactionUseCase,
    CreateBalanceAdjustmentUseCase,
    CreateTransactionUseCase,
    DeleteTransactionUseCase,
    GetTransactionUseCase,
    ListTransactionsUseCase,
    UpdateTransactionUseCase,
  ];
  const useCaseMocks = new Map<Type, jest.Mock>(useCaseClasses.map(useCase => [useCase, jest.fn()]));

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [AccountsController, CategoriesController, TransactionsController],
      providers: [
        ...useCaseClasses.map(useCase => ({ provide: useCase, useValue: { execute: useCaseMocks.get(useCase) } })),
        { provide: AccountTemplateResponseAssembler, useValue: { toDto: jest.fn() } },
        { provide: APP_GUARD, useClass: TestSessionGuard },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalFilters(new AppExceptionFilter({ notify } as unknown as OperationalAlertService));
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
        exceptionFactory: createValidationException,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const expectNoUseCaseOrAlertCall = () => {
    for (const mock of useCaseMocks.values()) {
      expect(mock).not.toHaveBeenCalled();
    }
    expect(notify).not.toHaveBeenCalled();
  };

  describe('non-UUID :id on accounts and categories routes', () => {
    const routes: Array<{ method: 'get' | 'patch' | 'post' | 'delete'; path: string; body?: object }> = [
      { method: 'patch', path: `/accounts/${INVALID_ID}`, body: { name: 'Conta' } },
      { method: 'patch', path: `/accounts/${INVALID_ID}/archive` },
      { method: 'patch', path: `/accounts/${INVALID_ID}/unarchive` },
      { method: 'patch', path: `/accounts/${INVALID_ID}/default` },
      { method: 'get', path: `/categories/${INVALID_ID}` },
      { method: 'patch', path: `/categories/${INVALID_ID}`, body: { displayName: 'Mercado' } },
      { method: 'patch', path: `/categories/${INVALID_ID}/archive` },
      { method: 'patch', path: `/categories/${INVALID_ID}/unarchive` },
      { method: 'delete', path: `/categories/${INVALID_ID}` },
      { method: 'post', path: `/categories/${INVALID_ID}/delete-with-merge`, body: { targetCategoryId: VALID_UUID } },
    ];

    it.each(routes)('rejects $method $path with 400 before reaching the use case or the alert service', async route => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        [route.method](route.path)
        .set('Authorization', TEST_BEARER_TOKEN)
        .send(route.body)
        .expect(400);

      expect(response.body).toEqual(
        expect.objectContaining({ statusCode: 400, code: 'BAD_REQUEST', path: route.path }),
      );
      expectNoUseCaseOrAlertCall();
    });
  });

  describe('page upper bound', () => {
    it.each([
      { path: '/transactions', max: TRANSACTION_LIST_MAX_PAGE },
      { path: '/categories', max: CATEGORY_LIST_MAX_PAGE },
    ])('rejects $path with page above $max or 1e18 with 400 VALIDATION_ERROR', async ({ path, max }) => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      for (const page of [String(max + 1), '1000000000000000000']) {
        const response = await request(httpServer)
          .get(path)
          .query({ page })
          .set('Authorization', TEST_BEARER_TOKEN)
          .expect(400);

        expect(response.body).toEqual(expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }));
      }
      expectNoUseCaseOrAlertCall();
    });

    it.each([
      { path: '/transactions', max: TRANSACTION_LIST_MAX_PAGE, useCase: ListTransactionsUseCase },
      { path: '/categories', max: CATEGORY_LIST_MAX_PAGE, useCase: ListCategoriesUseCase },
    ])('forwards page equal to the maximum on $path', async ({ path, max, useCase }) => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];
      const execute = useCaseMocks.get(useCase)!;
      execute.mockRejectedValue(new HttpException('stop after validation', HttpStatus.I_AM_A_TEAPOT));

      await request(httpServer).get(path).query({ page: max }).set('Authorization', TEST_BEARER_TOKEN);

      expect(execute).toHaveBeenCalledWith(expect.objectContaining({ page: max }));
    });
  });

  describe('category sortOrder upper bound', () => {
    it('rejects POST /categories with sortOrder above the PostgreSQL integer maximum', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/categories')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ displayName: 'x', type: CategoryType.EXPENSE, sortOrder: CATEGORY_SORT_ORDER_MAX + 1 })
        .expect(400);

      expect(response.body).toEqual(expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }));
      expectNoUseCaseOrAlertCall();
    });

    it('rejects PATCH /categories/:id with sortOrder above the PostgreSQL integer maximum', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .patch(`/categories/${VALID_UUID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ sortOrder: CATEGORY_SORT_ORDER_MAX + 1 })
        .expect(400);

      expect(response.body).toEqual(expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }));
      expectNoUseCaseOrAlertCall();
    });

    it('forwards sortOrder equal to the PostgreSQL integer maximum on POST /categories', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];
      const execute = useCaseMocks.get(CreateCategoryUseCase)!;
      execute.mockRejectedValue(new HttpException('stop after validation', HttpStatus.I_AM_A_TEAPOT));

      await request(httpServer)
        .post('/categories')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ displayName: 'x', type: CategoryType.EXPENSE, sortOrder: CATEGORY_SORT_ORDER_MAX });

      expect(execute).toHaveBeenCalledWith(expect.objectContaining({ sortOrder: CATEGORY_SORT_ORDER_MAX }));
    });
  });
});
