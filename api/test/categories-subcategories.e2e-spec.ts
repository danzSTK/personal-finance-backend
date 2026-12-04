import { Email } from '@/common/domain/value-objects/email.value-object';
import { AppExceptionFilter } from '@/common/filters';
import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import {
  CategoryType,
  ColorToken,
  IconKey,
  TransactionStatus,
  TransactionType,
  UserStatus,
} from '@/common/models/enums';
import { toDateOnly } from '@/common/utils/date-only';
import { createValidationException } from '@/common/validation';
import {
  CategoryErrorCodes,
  CategoryHasActiveSubcategoriesError,
  CategoryHasSubcategoriesError,
  CategoryHierarchyDepthExceededError,
  CategoryNameAlreadyExistsError,
  CategoryParentArchivedError,
  CategoryParentNotFoundError,
  CategoryParentTypeMismatchError,
} from '@/modules/categories/application/errors';
import { ArchiveCategoryUseCase } from '@/modules/categories/application/use-cases/archive-category/archive-category.use-case';
import { CreateCategoryUseCase } from '@/modules/categories/application/use-cases/create-category/create-category.use-case';
import { DeleteCategoryWithMergeUseCase } from '@/modules/categories/application/use-cases/delete-category-with-merge/delete-category-with-merge.use-case';
import { DeleteCategoryUseCase } from '@/modules/categories/application/use-cases/delete-category/delete-category.use-case';
import { GetCategoryMetadataUseCase } from '@/modules/categories/application/use-cases/get-category-metadata/get-category-metadata.use-case';
import { GetCategoryUseCase } from '@/modules/categories/application/use-cases/get-category/get-category.use-case';
import { ListCategoriesUseCase } from '@/modules/categories/application/use-cases/list-categories/list-categories.use-case';
import { UnarchiveCategoryUseCase } from '@/modules/categories/application/use-cases/unarchive-category/unarchive-category.use-case';
import { UpdateCategoryUseCase } from '@/modules/categories/application/use-cases/update-category/update-category.use-case';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { InvalidCategoryError } from '@/modules/categories/domain/errors';
import { CategoriesController } from '@/modules/categories/presentation/http/categories.controller';
import { ConfirmTransactionUseCase } from '@/modules/transactions/application/use-cases/confirm-transaction/confirm-transaction.use-case';
import { CreateBalanceAdjustmentUseCase } from '@/modules/transactions/application/use-cases/create-balance-adjustment/create-balance-adjustment.use-case';
import { CreateTransactionUseCase } from '@/modules/transactions/application/use-cases/create-transaction/create-transaction.use-case';
import { DeleteTransactionUseCase } from '@/modules/transactions/application/use-cases/delete-transaction/delete-transaction.use-case';
import { GetTransactionUseCase } from '@/modules/transactions/application/use-cases/get-transaction/get-transaction.use-case';
import { ListTransactionsUseCase } from '@/modules/transactions/application/use-cases/list-transactions/list-transactions.use-case';
import { UpdateTransactionUseCase } from '@/modules/transactions/application/use-cases/update-transaction/update-transaction.use-case';
import { Transaction } from '@/modules/transactions/domain/entities/transaction.entity';
import { TransactionsController } from '@/modules/transactions/presentation/http/transactions.controller';
import { User } from '@/modules/users/domain/entities/user.entity';
import { CanActivate, ExecutionContext, INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

const TEST_BEARER_TOKEN = 'Bearer categories-subcategories-e2e-token';
const TEST_USER_ID = '11111111-1111-4111-a111-111111111111';
const TEST_ACCOUNT_ID = '22222222-2222-4222-a222-222222222222';
const ROOT_CATEGORY_ID = '33333333-3333-4333-a333-333333333333';
const OTHER_ROOT_CATEGORY_ID = '44444444-4444-4444-a444-444444444444';
const SUBCATEGORY_ID = '55555555-5555-4555-a555-555555555555';
const TARGET_CATEGORY_ID = '66666666-6666-4666-a666-666666666666';
const TRANSACTION_ID = '77777777-7777-4777-a777-777777777777';

class TestSessionGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const httpRequest = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: User;
    }>();

    if (httpRequest.headers.authorization !== TEST_BEARER_TOKEN) {
      throw new UnauthorizedException('Session is missing or invalid.');
    }

    httpRequest.user = createTestUser();
    return true;
  }
}

describe('Categories and subcategories HTTP contract (e2e)', () => {
  let app: INestApplication;

  const createCategoryExecute = jest.fn<
    ReturnType<CreateCategoryUseCase['execute']>,
    Parameters<CreateCategoryUseCase['execute']>
  >();
  const listCategoriesExecute = jest.fn<
    ReturnType<ListCategoriesUseCase['execute']>,
    Parameters<ListCategoriesUseCase['execute']>
  >();
  const getCategoryExecute = jest.fn<
    ReturnType<GetCategoryUseCase['execute']>,
    Parameters<GetCategoryUseCase['execute']>
  >();
  const updateCategoryExecute = jest.fn<
    ReturnType<UpdateCategoryUseCase['execute']>,
    Parameters<UpdateCategoryUseCase['execute']>
  >();
  const archiveCategoryExecute = jest.fn<
    ReturnType<ArchiveCategoryUseCase['execute']>,
    Parameters<ArchiveCategoryUseCase['execute']>
  >();
  const unarchiveCategoryExecute = jest.fn<
    ReturnType<UnarchiveCategoryUseCase['execute']>,
    Parameters<UnarchiveCategoryUseCase['execute']>
  >();
  const deleteCategoryExecute = jest.fn<
    ReturnType<DeleteCategoryUseCase['execute']>,
    Parameters<DeleteCategoryUseCase['execute']>
  >();
  const deleteCategoryWithMergeExecute = jest.fn<
    ReturnType<DeleteCategoryWithMergeUseCase['execute']>,
    Parameters<DeleteCategoryWithMergeUseCase['execute']>
  >();
  const listTransactionsExecute = jest.fn<
    ReturnType<ListTransactionsUseCase['execute']>,
    Parameters<ListTransactionsUseCase['execute']>
  >();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [CategoriesController, TransactionsController],
      providers: [
        { provide: CreateCategoryUseCase, useValue: { execute: createCategoryExecute } },
        { provide: ListCategoriesUseCase, useValue: { execute: listCategoriesExecute } },
        { provide: GetCategoryUseCase, useValue: { execute: getCategoryExecute } },
        { provide: UpdateCategoryUseCase, useValue: { execute: updateCategoryExecute } },
        { provide: ArchiveCategoryUseCase, useValue: { execute: archiveCategoryExecute } },
        { provide: UnarchiveCategoryUseCase, useValue: { execute: unarchiveCategoryExecute } },
        { provide: DeleteCategoryUseCase, useValue: { execute: deleteCategoryExecute } },
        { provide: DeleteCategoryWithMergeUseCase, useValue: { execute: deleteCategoryWithMergeExecute } },
        { provide: GetCategoryMetadataUseCase, useValue: { execute: jest.fn() } },
        { provide: CreateTransactionUseCase, useValue: { execute: jest.fn() } },
        { provide: CreateBalanceAdjustmentUseCase, useValue: { execute: jest.fn() } },
        { provide: ListTransactionsUseCase, useValue: { execute: listTransactionsExecute } },
        { provide: GetTransactionUseCase, useValue: { execute: jest.fn() } },
        { provide: UpdateTransactionUseCase, useValue: { execute: jest.fn() } },
        { provide: ConfirmTransactionUseCase, useValue: { execute: jest.fn() } },
        { provide: DeleteTransactionUseCase, useValue: { execute: jest.fn() } },
        { provide: APP_GUARD, useClass: TestSessionGuard },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalFilters(new AppExceptionFilter());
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

    const rootCategory = createRootCategory();
    const subcategory = createSubcategory();
    const transaction = createExpenseTransaction(SUBCATEGORY_ID);

    createCategoryExecute.mockResolvedValue(rootCategory);
    listCategoriesExecute.mockResolvedValue({
      items: [{ category: rootCategory, children: [subcategory] }],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    });
    getCategoryExecute.mockResolvedValue({
      category: rootCategory,
      children: [subcategory],
    });
    updateCategoryExecute.mockResolvedValue(subcategory);
    archiveCategoryExecute.mockResolvedValue(undefined);
    unarchiveCategoryExecute.mockResolvedValue(undefined);
    deleteCategoryExecute.mockResolvedValue(undefined);
    deleteCategoryWithMergeExecute.mockResolvedValue(undefined);
    listTransactionsExecute.mockResolvedValue({
      items: [transaction],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
      summary: {
        income: { pendingCents: 0, effectiveCents: 0, totalCents: 0 },
        expense: { pendingCents: 0, effectiveCents: 2500, totalCents: 2500 },
        balance: { pendingDeltaCents: 0, effectiveDeltaCents: -2500, expectedBalanceCents: -2500 },
      },
    });
  });

  describe('Authentication', () => {
    it('rejects unauthenticated requests on categories and transactions routes with 401 UNAUTHORIZED', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const categoriesResponse = await request(httpServer).get('/categories').expect(401);
      expect(categoriesResponse.body).toEqual(
        expect.objectContaining({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          path: '/categories',
        }),
      );
      expect(listCategoriesExecute).not.toHaveBeenCalled();

      const createResponse = await request(httpServer)
        .post('/categories')
        .send({ displayName: 'Alimentação', type: CategoryType.EXPENSE })
        .expect(401);
      expect(createResponse.body).toEqual(
        expect.objectContaining({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          path: '/categories',
        }),
      );
      expect(createCategoryExecute).not.toHaveBeenCalled();

      const transactionsResponse = await request(httpServer).get('/transactions').expect(401);
      expect(transactionsResponse.body).toEqual(
        expect.objectContaining({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          path: '/transactions',
        }),
      );
      expect(listTransactionsExecute).not.toHaveBeenCalled();
    });
  });

  describe('POST /categories', () => {
    it('creates a root category with required type and returns 201 with parentId: null', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/categories')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({
          displayName: 'Alimentação',
          type: CategoryType.EXPENSE,
          colorToken: ColorToken.EMERALD,
          iconKey: IconKey.UTENSILS,
        })
        .expect(201);

      expect(response.body).toEqual(
        expect.objectContaining({
          object: RESPONSE_OBJECT_TYPES.CATEGORY_ITEM,
          id: ROOT_CATEGORY_ID,
          parentId: null,
          name: 'alimentacao',
          displayName: 'Alimentação',
          type: CategoryType.EXPENSE,
          colorToken: ColorToken.EMERALD,
          iconKey: IconKey.UTENSILS,
        }),
      );
      expect(createCategoryExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        parentId: undefined,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
        description: undefined,
        colorToken: ColorToken.EMERALD,
        iconKey: IconKey.UTENSILS,
        includeInReports: undefined,
        sortOrder: undefined,
      });
    });

    it('rejects root category creation without type with 400 VALIDATION_ERROR', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/categories')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({
          displayName: 'Alimentação',
        })
        .expect(400);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          path: '/categories',
        }),
      );
      expect(createCategoryExecute).not.toHaveBeenCalled();
    });

    it('creates a subcategory with parentId without type and returns raw null visual tokens', async () => {
      createCategoryExecute.mockResolvedValueOnce(
        createSubcategory({
          colorToken: null,
          iconKey: null,
        }),
      );
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/categories')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({
          parentId: ROOT_CATEGORY_ID,
          displayName: 'Restaurantes',
        })
        .expect(201);

      expect(response.body).toEqual(
        expect.objectContaining({
          object: RESPONSE_OBJECT_TYPES.CATEGORY_ITEM,
          id: SUBCATEGORY_ID,
          parentId: ROOT_CATEGORY_ID,
          name: 'restaurantes',
          displayName: 'Restaurantes',
          type: CategoryType.EXPENSE,
          colorToken: null,
          iconKey: null,
        }),
      );
      expect(createCategoryExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        parentId: ROOT_CATEGORY_ID,
        displayName: 'Restaurantes',
        type: undefined,
        description: undefined,
        colorToken: undefined,
        iconKey: undefined,
        includeInReports: undefined,
        sortOrder: undefined,
      });
    });

    it('creates a subcategory when both parentId and type are provided', async () => {
      createCategoryExecute.mockResolvedValueOnce(createSubcategory());
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/categories')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({
          parentId: ROOT_CATEGORY_ID,
          displayName: 'Restaurantes',
          type: CategoryType.EXPENSE,
        })
        .expect(201);

      expect(response.body).toEqual(
        expect.objectContaining({
          object: RESPONSE_OBJECT_TYPES.CATEGORY_ITEM,
          id: SUBCATEGORY_ID,
          parentId: ROOT_CATEGORY_ID,
          type: CategoryType.EXPENSE,
        }),
      );
      expect(createCategoryExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: TEST_USER_ID,
          parentId: ROOT_CATEGORY_ID,
          displayName: 'Restaurantes',
          type: CategoryType.EXPENSE,
        }),
      );
    });

    it('rejects invalid non-UUID parentId with 400 VALIDATION_ERROR', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/categories')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({
          parentId: 'not-a-uuid',
          displayName: 'Restaurantes',
          type: CategoryType.EXPENSE,
        })
        .expect(400);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          path: '/categories',
        }),
      );
      expect(createCategoryExecute).not.toHaveBeenCalled();
    });

    it.each([
      {
        name: `CategoryParentNotFoundError -> 404 ${CategoryErrorCodes.CATEGORY_PARENT_NOT_FOUND}`,
        error: () => new CategoryParentNotFoundError(),
        expectedStatus: 404,
        expectedCode: CategoryErrorCodes.CATEGORY_PARENT_NOT_FOUND,
      },
      {
        name: `CategoryParentArchivedError -> 409 ${CategoryErrorCodes.CATEGORY_PARENT_ARCHIVED}`,
        error: () => new CategoryParentArchivedError(),
        expectedStatus: 409,
        expectedCode: CategoryErrorCodes.CATEGORY_PARENT_ARCHIVED,
      },
      {
        name: `CategoryParentTypeMismatchError -> 409 ${CategoryErrorCodes.CATEGORY_PARENT_TYPE_MISMATCH}`,
        error: () => new CategoryParentTypeMismatchError(),
        expectedStatus: 409,
        expectedCode: CategoryErrorCodes.CATEGORY_PARENT_TYPE_MISMATCH,
      },
      {
        name: `CategoryHierarchyDepthExceededError -> 409 ${CategoryErrorCodes.CATEGORY_HIERARCHY_DEPTH_EXCEEDED}`,
        error: () => new CategoryHierarchyDepthExceededError(),
        expectedStatus: 409,
        expectedCode: CategoryErrorCodes.CATEGORY_HIERARCHY_DEPTH_EXCEEDED,
      },
      {
        name: 'CategoryNameAlreadyExistsError -> 409 CATEGORY_NAME_ALREADY_EXISTS',
        error: () => new CategoryNameAlreadyExistsError(),
        expectedStatus: 409,
        expectedCode: 'CATEGORY_NAME_ALREADY_EXISTS',
      },
    ])('maps $name via AppExceptionFilter', async ({ error, expectedStatus, expectedCode }) => {
      createCategoryExecute.mockRejectedValueOnce(error());
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/categories')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({
          parentId: ROOT_CATEGORY_ID,
          displayName: 'Restaurantes',
        })
        .expect(expectedStatus);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: expectedStatus,
          code: expectedCode,
          path: '/categories',
        }),
      );
    });
  });

  describe('GET /categories', () => {
    it('returns tree data with parentId: null on roots, children[] pointing to parent, and pagination meta', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer).get('/categories').set('Authorization', TEST_BEARER_TOKEN).expect(200);

      expect(response.body).toEqual({
        object: RESPONSE_OBJECT_TYPES.CATEGORY_LIST,
        data: [
          expect.objectContaining({
            object: RESPONSE_OBJECT_TYPES.CATEGORY_TREE_ITEM,
            id: ROOT_CATEGORY_ID,
            parentId: null,
            displayName: 'Alimentação',
            children: [
              expect.objectContaining({
                object: RESPONSE_OBJECT_TYPES.CATEGORY_ITEM,
                id: SUBCATEGORY_ID,
                parentId: ROOT_CATEGORY_ID,
                displayName: 'Restaurantes',
              }),
            ],
          }),
        ],
        meta: {
          total: 1,
          page: 1,
          limit: 20,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
    });

    it('forwards includeArchived, type, search, page, and limit with proper types', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      await request(httpServer)
        .get('/categories')
        .query({
          includeArchived: 'true',
          type: CategoryType.EXPENSE,
          search: 'restaurantes',
          page: '2',
          limit: '10',
        })
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(200);

      expect(listCategoriesExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        includeArchived: true,
        type: CategoryType.EXPENSE,
        search: 'restaurantes',
        page: 2,
        limit: 10,
      });
    });
  });

  describe('GET /categories/:id', () => {
    it('returns parentId: null and children[] when category is a root category', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .get(`/categories/${ROOT_CATEGORY_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(200);

      expect(response.body).toEqual(
        expect.objectContaining({
          object: RESPONSE_OBJECT_TYPES.CATEGORY_TREE_ITEM,
          id: ROOT_CATEGORY_ID,
          parentId: null,
          children: [
            expect.objectContaining({
              object: RESPONSE_OBJECT_TYPES.CATEGORY_ITEM,
              id: SUBCATEGORY_ID,
              parentId: ROOT_CATEGORY_ID,
            }),
          ],
        }),
      );
      expect(getCategoryExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        categoryId: ROOT_CATEGORY_ID,
        includeArchived: undefined,
      });
    });

    it('returns parentId and omits the children property when category is a subcategory', async () => {
      getCategoryExecute.mockResolvedValueOnce({
        category: createSubcategory(),
        children: undefined,
      });
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .get(`/categories/${SUBCATEGORY_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(200);

      const body = response.body as Record<string, unknown>;
      expect(body.object).toBe(RESPONSE_OBJECT_TYPES.CATEGORY_ITEM);
      expect(body.id).toBe(SUBCATEGORY_ID);
      expect(body.parentId).toBe(ROOT_CATEGORY_ID);
      expect('children' in body).toBe(false);
    });

    it('forwards includeArchived=true and includeArchived=false as booleans and rejects invalid value with 400', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      await request(httpServer)
        .get(`/categories/${ROOT_CATEGORY_ID}`)
        .query({ includeArchived: 'true' })
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(200);

      expect(getCategoryExecute).toHaveBeenNthCalledWith(1, {
        userId: TEST_USER_ID,
        categoryId: ROOT_CATEGORY_ID,
        includeArchived: true,
      });

      await request(httpServer)
        .get(`/categories/${ROOT_CATEGORY_ID}`)
        .query({ includeArchived: 'false' })
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(200);

      expect(getCategoryExecute).toHaveBeenNthCalledWith(2, {
        userId: TEST_USER_ID,
        categoryId: ROOT_CATEGORY_ID,
        includeArchived: false,
      });

      const invalidResponse = await request(httpServer)
        .get(`/categories/${ROOT_CATEGORY_ID}`)
        .query({ includeArchived: 'invalid' })
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(400);

      expect(invalidResponse.body).toEqual(
        expect.objectContaining({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          path: `/categories/${ROOT_CATEGORY_ID}?includeArchived=invalid`,
        }),
      );
      expect(getCategoryExecute).toHaveBeenCalledTimes(2);
    });
  });

  describe('PATCH /categories/:id', () => {
    it('accepts parentId UUID to move/demote a category and parentId: null to promote to root', async () => {
      updateCategoryExecute
        .mockResolvedValueOnce(createSubcategory({ parentId: OTHER_ROOT_CATEGORY_ID }))
        .mockResolvedValueOnce(
          createRootCategory({ id: SUBCATEGORY_ID, displayName: 'Restaurantes', name: 'restaurantes' }),
        );
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const moveResponse = await request(httpServer)
        .patch(`/categories/${SUBCATEGORY_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ parentId: OTHER_ROOT_CATEGORY_ID })
        .expect(200);

      expect(moveResponse.body).toEqual(
        expect.objectContaining({
          object: RESPONSE_OBJECT_TYPES.CATEGORY_ITEM,
          id: SUBCATEGORY_ID,
          parentId: OTHER_ROOT_CATEGORY_ID,
        }),
      );
      expect(updateCategoryExecute).toHaveBeenNthCalledWith(1, {
        userId: TEST_USER_ID,
        categoryId: SUBCATEGORY_ID,
        patch: { parentId: OTHER_ROOT_CATEGORY_ID },
      });

      const promoteResponse = await request(httpServer)
        .patch(`/categories/${SUBCATEGORY_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ parentId: null })
        .expect(200);

      expect(promoteResponse.body).toEqual(
        expect.objectContaining({
          object: RESPONSE_OBJECT_TYPES.CATEGORY_ITEM,
          id: SUBCATEGORY_ID,
          parentId: null,
        }),
      );
      expect(updateCategoryExecute).toHaveBeenNthCalledWith(2, {
        userId: TEST_USER_ID,
        categoryId: SUBCATEGORY_ID,
        patch: { parentId: null },
      });
    });

    it('rejects non-UUID parentId with 400 VALIDATION_ERROR', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .patch(`/categories/${SUBCATEGORY_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ parentId: 'invalid-uuid' })
        .expect(400);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          path: `/categories/${SUBCATEGORY_ID}`,
        }),
      );
      expect(updateCategoryExecute).not.toHaveBeenCalled();
    });

    it.each([
      {
        name: 'InvalidCategoryError -> 400 INVALID_CATEGORY',
        error: () => new InvalidCategoryError('Category cannot be its own parent.'),
        expectedStatus: 400,
        expectedCode: 'INVALID_CATEGORY',
      },
      {
        name: `CategoryHierarchyDepthExceededError -> 409 ${CategoryErrorCodes.CATEGORY_HIERARCHY_DEPTH_EXCEEDED}`,
        error: () => new CategoryHierarchyDepthExceededError(),
        expectedStatus: 409,
        expectedCode: CategoryErrorCodes.CATEGORY_HIERARCHY_DEPTH_EXCEEDED,
      },
      {
        name: `CategoryParentNotFoundError -> 404 ${CategoryErrorCodes.CATEGORY_PARENT_NOT_FOUND}`,
        error: () => new CategoryParentNotFoundError(),
        expectedStatus: 404,
        expectedCode: CategoryErrorCodes.CATEGORY_PARENT_NOT_FOUND,
      },
    ])('maps $name via AppExceptionFilter', async ({ error, expectedStatus, expectedCode }) => {
      updateCategoryExecute.mockRejectedValueOnce(error());
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .patch(`/categories/${SUBCATEGORY_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ parentId: OTHER_ROOT_CATEGORY_ID })
        .expect(expectedStatus);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: expectedStatus,
          code: expectedCode,
          path: `/categories/${SUBCATEGORY_ID}`,
        }),
      );
    });
  });

  describe('PATCH /categories/:id/archive', () => {
    it('returns 204 on success', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      await request(httpServer)
        .patch(`/categories/${ROOT_CATEGORY_ID}/archive`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(204);

      expect(archiveCategoryExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        categoryId: ROOT_CATEGORY_ID,
      });
    });

    it('maps CategoryHasActiveSubcategoriesError to 409 CATEGORY_HAS_ACTIVE_SUBCATEGORIES', async () => {
      archiveCategoryExecute.mockRejectedValueOnce(new CategoryHasActiveSubcategoriesError());
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .patch(`/categories/${ROOT_CATEGORY_ID}/archive`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(409);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 409,
          code: CategoryErrorCodes.CATEGORY_HAS_ACTIVE_SUBCATEGORIES,
          path: `/categories/${ROOT_CATEGORY_ID}/archive`,
        }),
      );
    });
  });

  describe('PATCH /categories/:id/unarchive', () => {
    it('returns 204 on success', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      await request(httpServer)
        .patch(`/categories/${SUBCATEGORY_ID}/unarchive`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(204);

      expect(unarchiveCategoryExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        categoryId: SUBCATEGORY_ID,
      });
    });

    it('maps CategoryParentArchivedError to 409 CATEGORY_PARENT_ARCHIVED', async () => {
      unarchiveCategoryExecute.mockRejectedValueOnce(new CategoryParentArchivedError());
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .patch(`/categories/${SUBCATEGORY_ID}/unarchive`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(409);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 409,
          code: CategoryErrorCodes.CATEGORY_PARENT_ARCHIVED,
          path: `/categories/${SUBCATEGORY_ID}/unarchive`,
        }),
      );
    });
  });

  describe('DELETE /categories/:id and POST /categories/:id/delete-with-merge', () => {
    it('returns 204 on DELETE /categories/:id success', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      await request(httpServer)
        .delete(`/categories/${SUBCATEGORY_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(204);

      expect(deleteCategoryExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        categoryId: SUBCATEGORY_ID,
      });
    });

    it('maps CategoryHasSubcategoriesError on DELETE /categories/:id to 409 CATEGORY_HAS_SUBCATEGORIES', async () => {
      deleteCategoryExecute.mockRejectedValueOnce(new CategoryHasSubcategoriesError());
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .delete(`/categories/${ROOT_CATEGORY_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(409);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 409,
          code: CategoryErrorCodes.CATEGORY_HAS_SUBCATEGORIES,
          path: `/categories/${ROOT_CATEGORY_ID}`,
        }),
      );
    });

    it('returns 204 on POST /categories/:id/delete-with-merge success', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      await request(httpServer)
        .post(`/categories/${SUBCATEGORY_ID}/delete-with-merge`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ targetCategoryId: TARGET_CATEGORY_ID })
        .expect(204);

      expect(deleteCategoryWithMergeExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        categoryId: SUBCATEGORY_ID,
        targetCategoryId: TARGET_CATEGORY_ID,
      });
    });

    it('maps CategoryHasSubcategoriesError on POST /categories/:id/delete-with-merge to 409 CATEGORY_HAS_SUBCATEGORIES', async () => {
      deleteCategoryWithMergeExecute.mockRejectedValueOnce(new CategoryHasSubcategoriesError());
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post(`/categories/${ROOT_CATEGORY_ID}/delete-with-merge`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ targetCategoryId: TARGET_CATEGORY_ID })
        .expect(409);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 409,
          code: CategoryErrorCodes.CATEGORY_HAS_SUBCATEGORIES,
          path: `/categories/${ROOT_CATEGORY_ID}/delete-with-merge`,
        }),
      );
    });
  });

  describe('GET /transactions', () => {
    it('accepts categoryId without includeSubcategories and forwards includeSubcategories: undefined', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .get('/transactions')
        .query({ categoryId: ROOT_CATEGORY_ID })
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(200);

      expect(response.body).toEqual(
        expect.objectContaining({
          object: 'transaction.list',
          data: [expect.objectContaining({ id: TRANSACTION_ID, categoryId: SUBCATEGORY_ID })],
        }),
      );
      expect(listTransactionsExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: TEST_USER_ID,
          categoryId: ROOT_CATEGORY_ID,
          includeSubcategories: undefined,
        }),
      );
    });

    it('accepts categoryId with includeSubcategories=true and includeSubcategories=false as real booleans', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      await request(httpServer)
        .get('/transactions')
        .query({ categoryId: ROOT_CATEGORY_ID, includeSubcategories: 'true' })
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(200);

      expect(listTransactionsExecute).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          userId: TEST_USER_ID,
          categoryId: ROOT_CATEGORY_ID,
          includeSubcategories: true,
        }),
      );

      await request(httpServer)
        .get('/transactions')
        .query({ categoryId: ROOT_CATEGORY_ID, includeSubcategories: 'false' })
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(200);

      expect(listTransactionsExecute).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          userId: TEST_USER_ID,
          categoryId: ROOT_CATEGORY_ID,
          includeSubcategories: false,
        }),
      );
    });

    it('accepts includeSubcategories=false without categoryId', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      await request(httpServer)
        .get('/transactions')
        .query({ includeSubcategories: 'false' })
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(200);

      expect(listTransactionsExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: TEST_USER_ID,
          categoryId: undefined,
          includeSubcategories: false,
        }),
      );
    });

    it('rejects invalid includeSubcategories query param with 400 VALIDATION_ERROR', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .get('/transactions')
        .query({ categoryId: ROOT_CATEGORY_ID, includeSubcategories: 'invalid' })
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(400);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          path: `/transactions?categoryId=${ROOT_CATEGORY_ID}&includeSubcategories=invalid`,
        }),
      );
      expect(listTransactionsExecute).not.toHaveBeenCalled();
    });
  });
});

function createTestUser(): User {
  const now = new Date('2026-06-01T10:00:00.000Z');
  return User.reconstitute(
    {
      email: Email.reconstitute('daniel@example.com'),
      userName: null,
      firstName: 'Daniel',
      lastName: 'Silva',
      status: UserStatus.ACTIVE,
      avatarAssetId: null,
      credentialVersion: 1,
      lastChangelogSeenAt: null,
      createdAt: now,
      updatedAt: now,
      authProviders: [],
    },
    TEST_USER_ID,
  );
}

function createRootCategory(overrides?: { id?: string; displayName?: string; name?: string }): Category {
  const now = new Date('2026-06-01T10:00:00.000Z');
  return Category.reconstitute(
    {
      userId: TEST_USER_ID,
      parentId: null,
      name: overrides?.name ?? 'alimentacao',
      displayName: overrides?.displayName ?? 'Alimentação',
      description: 'Gastos com alimentação',
      type: CategoryType.EXPENSE,
      colorToken: ColorToken.EMERALD,
      iconKey: IconKey.UTENSILS,
      isSystem: false,
      includeInReports: true,
      isArchived: false,
      archivedAt: null,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    },
    overrides?.id ?? ROOT_CATEGORY_ID,
  );
}

function createSubcategory(overrides?: {
  parentId?: string;
  colorToken?: ColorToken | null;
  iconKey?: IconKey | null;
}): Category {
  const now = new Date('2026-06-01T10:05:00.000Z');
  return Category.reconstitute(
    {
      userId: TEST_USER_ID,
      parentId: overrides?.parentId ?? ROOT_CATEGORY_ID,
      name: 'restaurantes',
      displayName: 'Restaurantes',
      description: null,
      type: CategoryType.EXPENSE,
      colorToken: overrides && 'colorToken' in overrides ? (overrides.colorToken ?? null) : null,
      iconKey: overrides && 'iconKey' in overrides ? (overrides.iconKey ?? null) : null,
      isSystem: false,
      includeInReports: true,
      isArchived: false,
      archivedAt: null,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    },
    SUBCATEGORY_ID,
  );
}

function createExpenseTransaction(categoryId: string): Transaction {
  const now = new Date('2026-06-15T12:00:00.000Z');
  return Transaction.reconstitute(
    {
      userId: TEST_USER_ID,
      accountId: TEST_ACCOUNT_ID,
      destinationAccountId: null,
      categoryId,
      type: TransactionType.EXPENSE,
      status: TransactionStatus.EFFECTIVE,
      amountCents: 2500,
      date: toDateOnly('2026-06-15'),
      effectiveAt: now,
      description: 'Almoço',
      direction: null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    TRANSACTION_ID,
  );
}
