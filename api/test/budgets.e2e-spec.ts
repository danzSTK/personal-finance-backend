import { Email } from '@/common/domain/value-objects/email.value-object';
import { AppExceptionFilter } from '@/common/filters';
import { RESPONSE_OBJECT_TYPES, type SupportedUserTimezone } from '@/common/models/constants';
import { ColorToken, IconKey, UserStatus } from '@/common/models/enums';
import { createValidationException } from '@/common/validation';
import {
  BudgetAlreadyExistsError,
  BudgetCategoryArchivedError,
  BudgetCategoryIneligibleError,
  BudgetCategoryNotFoundError,
  BudgetCopySameMonthError,
  BudgetErrorCodes,
  BudgetLimitBelowSubcategoriesSumError,
  BudgetNotFoundError,
  BudgetParentLimitExceededError,
} from '@/modules/budgets/application/errors';
import { CopyBudgetsUseCase } from '@/modules/budgets/application/use-cases/copy-budgets/copy-budgets.use-case';
import { CreateBudgetUseCase } from '@/modules/budgets/application/use-cases/create-budget/create-budget.use-case';
import { DeleteBudgetUseCase } from '@/modules/budgets/application/use-cases/delete-budget/delete-budget.use-case';
import { GetBudgetsOverviewUseCaseOutput } from '@/modules/budgets/application/use-cases/get-budgets-overview/get-budgets-overview.dto';
import { GetBudgetsOverviewUseCase } from '@/modules/budgets/application/use-cases/get-budgets-overview/get-budgets-overview.use-case';
import { UpdateBudgetUseCase } from '@/modules/budgets/application/use-cases/update-budget/update-budget.use-case';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { BudgetCopySkipReason, BudgetPacingStatus, BudgetPeriodType } from '@/modules/budgets/domain/enums';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';
import { BudgetsController } from '@/modules/budgets/presentation/http/budgets.controller';
import { CheckUsernameAvailabilityUseCase } from '@/modules/users/application/use-cases/check-username-availability/check-username.use-case';
import { GetUserProfileUseCase } from '@/modules/users/application/use-cases/get-user-profile/get-user-profile.use-case';
import { MarkChangelogSeenUseCase } from '@/modules/users/application/use-cases/mark-changelog-seen/mark-changelog-seen.use-case';
import { RemoveUserAvatarUseCase } from '@/modules/users/application/use-cases/remove-user-avatar/remove-user-avatar.use-case';
import { UpdateUserAvatarUseCase } from '@/modules/users/application/use-cases/update-user-avatar/update-user-avatar.use-case';
import { UpdateUserProfileUseCase } from '@/modules/users/application/use-cases/update-user-profile/update-user-profile.use-case';
import { UpdateUsernameUseCase } from '@/modules/users/application/use-cases/update-username/update-username.use-case';
import { User } from '@/modules/users/domain/entities/user.entity';
import { UsersController } from '@/modules/users/presentation/http/users.controller';
import { CanActivate, ExecutionContext, INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

const TEST_BEARER_TOKEN = 'Bearer budgets-e2e-token';
const TEST_USER_ID = '11111111-1111-4111-a111-111111111111';
const BUDGET_ID = '22222222-2222-4222-a222-222222222222';
const SUB_BUDGET_ID = '33333333-3333-4333-a333-333333333333';
const ROOT_CATEGORY_ID = '44444444-4444-4444-a444-444444444444';
const SUBCATEGORY_ID = '55555555-5555-4555-a555-555555555555';

let currentTestUser: User;

class TestSessionGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const httpRequest = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: User;
    }>();

    if (httpRequest.headers.authorization !== TEST_BEARER_TOKEN) {
      throw new UnauthorizedException('Session is missing or invalid.');
    }

    httpRequest.user = currentTestUser;
    return true;
  }
}

describe('Budgets and user timezone HTTP contract (e2e)', () => {
  let app: INestApplication;

  const getBudgetsOverviewExecute = jest.fn<
    ReturnType<GetBudgetsOverviewUseCase['execute']>,
    Parameters<GetBudgetsOverviewUseCase['execute']>
  >();
  const createBudgetExecute = jest.fn<
    ReturnType<CreateBudgetUseCase['execute']>,
    Parameters<CreateBudgetUseCase['execute']>
  >();
  const updateBudgetExecute = jest.fn<
    ReturnType<UpdateBudgetUseCase['execute']>,
    Parameters<UpdateBudgetUseCase['execute']>
  >();
  const deleteBudgetExecute = jest.fn<
    ReturnType<DeleteBudgetUseCase['execute']>,
    Parameters<DeleteBudgetUseCase['execute']>
  >();
  const copyBudgetsExecute = jest.fn<
    ReturnType<CopyBudgetsUseCase['execute']>,
    Parameters<CopyBudgetsUseCase['execute']>
  >();
  const getUserProfileExecute = jest.fn<
    ReturnType<GetUserProfileUseCase['execute']>,
    Parameters<GetUserProfileUseCase['execute']>
  >();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [BudgetsController, UsersController],
      providers: [
        { provide: GetBudgetsOverviewUseCase, useValue: { execute: getBudgetsOverviewExecute } },
        { provide: CreateBudgetUseCase, useValue: { execute: createBudgetExecute } },
        { provide: UpdateBudgetUseCase, useValue: { execute: updateBudgetExecute } },
        { provide: DeleteBudgetUseCase, useValue: { execute: deleteBudgetExecute } },
        { provide: CopyBudgetsUseCase, useValue: { execute: copyBudgetsExecute } },
        { provide: CheckUsernameAvailabilityUseCase, useValue: { execute: jest.fn() } },
        { provide: GetUserProfileUseCase, useValue: { execute: getUserProfileExecute } },
        { provide: MarkChangelogSeenUseCase, useValue: { execute: jest.fn() } },
        { provide: UpdateUserProfileUseCase, useValue: { execute: jest.fn() } },
        { provide: UpdateUserAvatarUseCase, useValue: { execute: jest.fn() } },
        { provide: RemoveUserAvatarUseCase, useValue: { execute: jest.fn() } },
        { provide: UpdateUsernameUseCase, useValue: { execute: jest.fn() } },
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
    currentTestUser = createTestUser('America/Sao_Paulo');

    getUserProfileExecute.mockImplementation(({ user }) =>
      Promise.resolve({
        user,
        avatarUrl: null,
      }),
    );
    getBudgetsOverviewExecute.mockResolvedValue(createOverviewOutput(BudgetPeriodType.CURRENT, '2026-12'));
    createBudgetExecute.mockResolvedValue(createBudgetEntity());
    updateBudgetExecute.mockResolvedValue(createBudgetEntity({ limitCents: 65000 }));
    deleteBudgetExecute.mockResolvedValue(undefined);
    copyBudgetsExecute.mockResolvedValue({
      object: RESPONSE_OBJECT_TYPES.BUDGET_COPY_RESULT,
      sourceYearMonth: '2026-12',
      targetYearMonth: '2027-01',
      copiedCount: 1,
      skippedCount: 1,
      skippedExistingCount: 0,
      skippedArchivedCount: 1,
      skippedConflictCount: 0,
      copied: [
        {
          id: BUDGET_ID,
          categoryId: ROOT_CATEGORY_ID,
          categoryDisplayName: 'Alimentação',
          yearMonth: '2027-01',
          limitCents: 50000,
        },
      ],
      skipped: [
        {
          categoryId: SUBCATEGORY_ID,
          categoryDisplayName: 'Padaria Antiga',
          limitCents: 10000,
          reason: BudgetCopySkipReason.ARCHIVED_CATEGORY,
          message: 'A categoria está arquivada e não pode receber novos orçamentos na cópia.',
        },
      ],
    });
  });

  describe('Authentication', () => {
    it('rejects unauthenticated requests on budgets routes with 401 UNAUTHORIZED', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const overviewRes = await request(httpServer).get('/budgets').expect(401);
      expect(overviewRes.body).toEqual(
        expect.objectContaining({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          path: '/budgets',
        }),
      );
      expect(getBudgetsOverviewExecute).not.toHaveBeenCalled();

      await request(httpServer)
        .post('/budgets')
        .send({ categoryId: ROOT_CATEGORY_ID, yearMonth: '2026-12', limitCents: 50000 })
        .expect(401);
      expect(createBudgetExecute).not.toHaveBeenCalled();

      await request(httpServer).patch(`/budgets/${BUDGET_ID}`).send({ limitCents: 60000 }).expect(401);
      expect(updateBudgetExecute).not.toHaveBeenCalled();

      await request(httpServer).delete(`/budgets/${BUDGET_ID}`).expect(401);
      expect(deleteBudgetExecute).not.toHaveBeenCalled();

      await request(httpServer)
        .post('/budgets/copy')
        .send({ sourceYearMonth: '2026-12', targetYearMonth: '2027-01' })
        .expect(401);
      expect(copyBudgetsExecute).not.toHaveBeenCalled();
    });
  });

  describe('GET /budgets', () => {
    it('forwards user.timezone when yearMonth is omitted and returns budget.overview', async () => {
      currentTestUser = createTestUser('Europe/Lisbon');
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer).get('/budgets').set('Authorization', TEST_BEARER_TOKEN).expect(200);

      expect(getBudgetsOverviewExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        timezone: 'Europe/Lisbon',
        yearMonth: undefined,
      });
      const body = response.body as {
        object: string;
        yearMonth: string;
        periodType: string;
        summary: Record<string, unknown>;
        items: Array<{ object: string; id: string; subcategories: Array<Record<string, unknown>> }>;
      };

      expect(body).toMatchObject({
        object: RESPONSE_OBJECT_TYPES.BUDGET_OVERVIEW,
        yearMonth: '2026-12',
        periodType: BudgetPeriodType.CURRENT,
      });
      expect(body.summary).toMatchObject({
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT,
        safeToSpendCents: 68000,
      });
      expect(body.items[0]).toMatchObject({
        object: RESPONSE_OBJECT_TYPES.BUDGET_ITEM,
        id: BUDGET_ID,
      });
      expect(body.items[0].subcategories[0]).toMatchObject({
        object: RESPONSE_OBJECT_TYPES.BUDGET_ITEM,
        id: SUB_BUDGET_ID,
      });
    });

    it.each([
      {
        periodType: BudgetPeriodType.CURRENT,
        yearMonth: '2026-12',
        expectedSummaryObject: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT,
      },
      {
        periodType: BudgetPeriodType.PAST,
        yearMonth: '2026-11',
        expectedSummaryObject: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_PAST,
      },
      {
        periodType: BudgetPeriodType.FUTURE,
        yearMonth: '2027-01',
        expectedSummaryObject: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_FUTURE,
      },
    ])(
      'returns $periodType summary with discriminator $expectedSummaryObject for ?yearMonth=$yearMonth',
      async ({ periodType, yearMonth, expectedSummaryObject }) => {
        getBudgetsOverviewExecute.mockResolvedValueOnce(createOverviewOutput(periodType, yearMonth));
        const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

        const response = await request(httpServer)
          .get('/budgets')
          .query({ yearMonth })
          .set('Authorization', TEST_BEARER_TOKEN)
          .expect(200);

        expect(getBudgetsOverviewExecute).toHaveBeenCalledWith({
          userId: TEST_USER_ID,
          timezone: 'America/Sao_Paulo',
          yearMonth,
        });
        const body = response.body as {
          object: string;
          yearMonth: string;
          periodType: string;
          summary: Record<string, unknown>;
        };
        expect(body).toMatchObject({
          object: RESPONSE_OBJECT_TYPES.BUDGET_OVERVIEW,
          yearMonth,
          periodType,
        });
        expect(body.summary).toMatchObject({
          object: expectedSummaryObject,
        });
      },
    );

    it.each(['0000-01', '2026-13', '2026-00', '2026-1'])(
      'rejects invalid query yearMonth=%s with 400 VALIDATION_ERROR',
      async invalidYearMonth => {
        const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

        const response = await request(httpServer)
          .get('/budgets')
          .query({ yearMonth: invalidYearMonth })
          .set('Authorization', TEST_BEARER_TOKEN)
          .expect(400);

        expect(response.body).toEqual(
          expect.objectContaining({
            statusCode: 400,
            code: 'VALIDATION_ERROR',
            path: `/budgets?yearMonth=${invalidYearMonth}`,
          }),
        );
        expect(getBudgetsOverviewExecute).not.toHaveBeenCalled();
      },
    );
  });

  describe('POST /budgets', () => {
    it('creates a budget and returns 201 Created with object: budget.item', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/budgets')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({
          categoryId: ROOT_CATEGORY_ID,
          yearMonth: '2026-12',
          limitCents: 50000,
        })
        .expect(201);

      expect(createBudgetExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        categoryId: ROOT_CATEGORY_ID,
        yearMonth: '2026-12',
        limitCents: 50000,
      });
      expect(response.body).toEqual({
        object: RESPONSE_OBJECT_TYPES.BUDGET_ITEM,
        id: BUDGET_ID,
        categoryId: ROOT_CATEGORY_ID,
        yearMonth: '2026-12',
        limitCents: 50000,
        createdAt: '2026-12-01T12:00:00.000Z',
        updatedAt: '2026-12-01T12:00:00.000Z',
      });
    });

    it.each([
      {
        label: 'limitCents = 0',
        payload: { categoryId: ROOT_CATEGORY_ID, yearMonth: '2026-12', limitCents: 0 },
      },
      {
        label: 'limitCents = -10',
        payload: { categoryId: ROOT_CATEGORY_ID, yearMonth: '2026-12', limitCents: -10 },
      },
      {
        label: 'limitCents non-integer',
        payload: { categoryId: ROOT_CATEGORY_ID, yearMonth: '2026-12', limitCents: 100.5 },
      },
      {
        label: 'categoryId non-UUID',
        payload: { categoryId: 'not-a-uuid', yearMonth: '2026-12', limitCents: 50000 },
      },
      {
        label: 'yearMonth = 0000-01',
        payload: { categoryId: ROOT_CATEGORY_ID, yearMonth: '0000-01', limitCents: 50000 },
      },
      {
        label: 'yearMonth = 2026-13',
        payload: { categoryId: ROOT_CATEGORY_ID, yearMonth: '2026-13', limitCents: 50000 },
      },
      {
        label: 'yearMonth = 2026-1',
        payload: { categoryId: ROOT_CATEGORY_ID, yearMonth: '2026-1', limitCents: 50000 },
      },
      {
        label: 'unknown property rejected by forbidNonWhitelisted',
        payload: { categoryId: ROOT_CATEGORY_ID, yearMonth: '2026-12', limitCents: 50000, extra: true },
      },
    ])('rejects invalid DTO payload ($label) with 400 VALIDATION_ERROR', async ({ payload }) => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/budgets')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send(payload)
        .expect(400);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          path: '/budgets',
        }),
      );
      expect(createBudgetExecute).not.toHaveBeenCalled();
    });

    it.each([
      {
        name: `BudgetCategoryNotFoundError -> 404 ${BudgetErrorCodes.BUDGET_CATEGORY_NOT_FOUND}`,
        error: () => new BudgetCategoryNotFoundError(),
        expectedStatus: 404,
        expectedCode: BudgetErrorCodes.BUDGET_CATEGORY_NOT_FOUND,
        expectedDetails: null,
      },
      {
        name: `BudgetAlreadyExistsError -> 409 ${BudgetErrorCodes.BUDGET_ALREADY_EXISTS}`,
        error: () => new BudgetAlreadyExistsError(),
        expectedStatus: 409,
        expectedCode: BudgetErrorCodes.BUDGET_ALREADY_EXISTS,
        expectedDetails: null,
      },
      {
        name: `BudgetCategoryIneligibleError -> 409 ${BudgetErrorCodes.BUDGET_CATEGORY_INELIGIBLE}`,
        error: () => new BudgetCategoryIneligibleError(),
        expectedStatus: 409,
        expectedCode: BudgetErrorCodes.BUDGET_CATEGORY_INELIGIBLE,
        expectedDetails: null,
      },
      {
        name: `BudgetCategoryArchivedError -> 409 ${BudgetErrorCodes.BUDGET_CATEGORY_ARCHIVED}`,
        error: () => new BudgetCategoryArchivedError(),
        expectedStatus: 409,
        expectedCode: BudgetErrorCodes.BUDGET_CATEGORY_ARCHIVED,
        expectedDetails: null,
      },
      {
        name: `BudgetParentLimitExceededError -> 409 ${BudgetErrorCodes.BUDGET_PARENT_LIMIT_EXCEEDED} with details`,
        error: () =>
          new BudgetParentLimitExceededError({
            parentCategoryId: ROOT_CATEGORY_ID,
            parentLimitCents: 50000,
            currentChildrenSumCents: 30000,
            requestedLimitCents: 30000,
            availableForChildrenCents: 20000,
          }),
        expectedStatus: 409,
        expectedCode: BudgetErrorCodes.BUDGET_PARENT_LIMIT_EXCEEDED,
        expectedDetails: {
          parentCategoryId: ROOT_CATEGORY_ID,
          parentLimitCents: 50000,
          currentChildrenSumCents: 30000,
          requestedLimitCents: 30000,
          availableForChildrenCents: 20000,
        },
      },
      {
        name: `BudgetLimitBelowSubcategoriesSumError -> 409 ${BudgetErrorCodes.BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM} with details`,
        error: () =>
          new BudgetLimitBelowSubcategoriesSumError({
            childrenSumCents: 40000,
            requestedLimitCents: 30000,
            deficitCents: 10000,
          }),
        expectedStatus: 409,
        expectedCode: BudgetErrorCodes.BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM,
        expectedDetails: {
          childrenSumCents: 40000,
          requestedLimitCents: 30000,
          deficitCents: 10000,
        },
      },
      {
        name: `InvalidBudgetError -> 400 ${BudgetErrorCodes.INVALID_BUDGET}`,
        error: () => new InvalidBudgetError('Invalid budget limit.'),
        expectedStatus: 400,
        expectedCode: BudgetErrorCodes.INVALID_BUDGET,
        expectedDetails: null,
      },
    ])('maps $name via AppExceptionFilter', async ({ error, expectedStatus, expectedCode, expectedDetails }) => {
      createBudgetExecute.mockRejectedValueOnce(error());
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/budgets')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({
          categoryId: ROOT_CATEGORY_ID,
          yearMonth: '2026-12',
          limitCents: 50000,
        })
        .expect(expectedStatus);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: expectedStatus,
          code: expectedCode,
          path: '/budgets',
          details: expectedDetails,
        }),
      );
    });
  });

  describe('PATCH /budgets/:id', () => {
    it('updates limitCents and returns 200 OK with object: budget.item', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .patch(`/budgets/${BUDGET_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ limitCents: 65000 })
        .expect(200);

      expect(updateBudgetExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        budgetId: BUDGET_ID,
        limitCents: 65000,
      });
      expect(response.body).toEqual(
        expect.objectContaining({
          object: RESPONSE_OBJECT_TYPES.BUDGET_ITEM,
          id: BUDGET_ID,
          limitCents: 65000,
        }),
      );
    });

    it('rejects non-UUID :id param with 400 BAD_REQUEST', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .patch('/budgets/not-a-uuid')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ limitCents: 65000 })
        .expect(400);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 400,
          code: 'BAD_REQUEST',
          path: '/budgets/not-a-uuid',
        }),
      );
      expect(updateBudgetExecute).not.toHaveBeenCalled();
    });

    it('rejects invalid limitCents in PATCH body with 400 VALIDATION_ERROR', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .patch(`/budgets/${BUDGET_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ limitCents: 0 })
        .expect(400);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          path: `/budgets/${BUDGET_ID}`,
        }),
      );
      expect(updateBudgetExecute).not.toHaveBeenCalled();
    });

    it.each([
      {
        name: `BudgetNotFoundError -> 404 ${BudgetErrorCodes.BUDGET_NOT_FOUND}`,
        error: () => new BudgetNotFoundError(),
        expectedStatus: 404,
        expectedCode: BudgetErrorCodes.BUDGET_NOT_FOUND,
        expectedDetails: null,
      },
      {
        name: `BudgetCategoryArchivedError -> 409 ${BudgetErrorCodes.BUDGET_CATEGORY_ARCHIVED}`,
        error: () => new BudgetCategoryArchivedError(),
        expectedStatus: 409,
        expectedCode: BudgetErrorCodes.BUDGET_CATEGORY_ARCHIVED,
        expectedDetails: null,
      },
      {
        name: `BudgetCategoryIneligibleError -> 409 ${BudgetErrorCodes.BUDGET_CATEGORY_INELIGIBLE}`,
        error: () => new BudgetCategoryIneligibleError(),
        expectedStatus: 409,
        expectedCode: BudgetErrorCodes.BUDGET_CATEGORY_INELIGIBLE,
        expectedDetails: null,
      },
      {
        name: `BudgetParentLimitExceededError -> 409 ${BudgetErrorCodes.BUDGET_PARENT_LIMIT_EXCEEDED} with details`,
        error: () =>
          new BudgetParentLimitExceededError({
            parentCategoryId: ROOT_CATEGORY_ID,
            parentLimitCents: 50000,
            currentChildrenSumCents: 20000,
            requestedLimitCents: 35000,
            availableForChildrenCents: 30000,
          }),
        expectedStatus: 409,
        expectedCode: BudgetErrorCodes.BUDGET_PARENT_LIMIT_EXCEEDED,
        expectedDetails: {
          parentCategoryId: ROOT_CATEGORY_ID,
          parentLimitCents: 50000,
          currentChildrenSumCents: 20000,
          requestedLimitCents: 35000,
          availableForChildrenCents: 30000,
        },
      },
      {
        name: `BudgetLimitBelowSubcategoriesSumError -> 409 ${BudgetErrorCodes.BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM} with details`,
        error: () =>
          new BudgetLimitBelowSubcategoriesSumError({
            childrenSumCents: 45000,
            requestedLimitCents: 40000,
            deficitCents: 5000,
          }),
        expectedStatus: 409,
        expectedCode: BudgetErrorCodes.BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM,
        expectedDetails: {
          childrenSumCents: 45000,
          requestedLimitCents: 40000,
          deficitCents: 5000,
        },
      },
    ])('maps $name via AppExceptionFilter', async ({ error, expectedStatus, expectedCode, expectedDetails }) => {
      updateBudgetExecute.mockRejectedValueOnce(error());
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .patch(`/budgets/${BUDGET_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({ limitCents: 40000 })
        .expect(expectedStatus);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: expectedStatus,
          code: expectedCode,
          path: `/budgets/${BUDGET_ID}`,
          details: expectedDetails,
        }),
      );
    });
  });

  describe('DELETE /budgets/:id', () => {
    it('deletes a budget and returns 204 No Content', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .delete(`/budgets/${BUDGET_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(204);

      expect(deleteBudgetExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        budgetId: BUDGET_ID,
      });
      expect(response.text).toBe('');
    });

    it('rejects non-UUID :id param with 400 BAD_REQUEST', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .delete('/budgets/not-a-uuid')
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(400);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 400,
          code: 'BAD_REQUEST',
          path: '/budgets/not-a-uuid',
        }),
      );
      expect(deleteBudgetExecute).not.toHaveBeenCalled();
    });

    it('maps BudgetNotFoundError to 404 BUDGET_NOT_FOUND', async () => {
      deleteBudgetExecute.mockRejectedValueOnce(new BudgetNotFoundError());
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .delete(`/budgets/${BUDGET_ID}`)
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(404);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 404,
          code: BudgetErrorCodes.BUDGET_NOT_FOUND,
          path: `/budgets/${BUDGET_ID}`,
        }),
      );
    });
  });

  describe('POST /budgets/copy', () => {
    it('copies budgets and returns 200 OK with object: budget.copy_result', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/budgets/copy')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({
          sourceYearMonth: '2026-12',
          targetYearMonth: '2027-01',
        })
        .expect(200);

      expect(copyBudgetsExecute).toHaveBeenCalledWith({
        userId: TEST_USER_ID,
        sourceYearMonth: '2026-12',
        targetYearMonth: '2027-01',
      });
      expect(response.body).toEqual(
        expect.objectContaining({
          object: RESPONSE_OBJECT_TYPES.BUDGET_COPY_RESULT,
          sourceYearMonth: '2026-12',
          targetYearMonth: '2027-01',
          copiedCount: 1,
          skippedCount: 1,
          skippedArchivedCount: 1,
        }),
      );
    });

    it('maps BudgetCopySameMonthError to 400 BUDGET_COPY_SAME_MONTH', async () => {
      copyBudgetsExecute.mockRejectedValueOnce(new BudgetCopySameMonthError());
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/budgets/copy')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({
          sourceYearMonth: '2026-12',
          targetYearMonth: '2026-12',
        })
        .expect(400);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 400,
          code: BudgetErrorCodes.BUDGET_COPY_SAME_MONTH,
          path: '/budgets/copy',
        }),
      );
    });

    it('rejects invalid yearMonth values in copy body with 400 VALIDATION_ERROR', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const response = await request(httpServer)
        .post('/budgets/copy')
        .set('Authorization', TEST_BEARER_TOKEN)
        .send({
          sourceYearMonth: '0000-01',
          targetYearMonth: '2026-13',
        })
        .expect(400);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          path: '/budgets/copy',
        }),
      );
      expect(copyBudgetsExecute).not.toHaveBeenCalled();
    });
  });

  describe('GET /users/me timezone exposure', () => {
    it('returns timezone America/Sao_Paulo by default and reflects the user timezone', async () => {
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const defaultResponse = await request(httpServer)
        .get('/users/me')
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(200);

      expect(defaultResponse.body).toEqual(
        expect.objectContaining({
          id: TEST_USER_ID,
          timezone: 'America/Sao_Paulo',
        }),
      );

      currentTestUser = createTestUser('Europe/Lisbon');
      const customResponse = await request(httpServer)
        .get('/users/me')
        .set('Authorization', TEST_BEARER_TOKEN)
        .expect(200);

      expect(customResponse.body).toEqual(
        expect.objectContaining({
          id: TEST_USER_ID,
          timezone: 'Europe/Lisbon',
        }),
      );
    });
  });
});

function createTestUser(timezone: SupportedUserTimezone): User {
  const timestamp = new Date('2026-12-01T12:00:00.000Z');
  return User.reconstitute(
    {
      email: Email.reconstitute('budgets.e2e@example.com'),
      userName: null,
      firstName: 'Daniel',
      lastName: 'Félix',
      status: UserStatus.ACTIVE,
      avatarAssetId: null,
      timezone,
      credentialVersion: 1,
      lastChangelogSeenAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
      authProviders: [],
    },
    TEST_USER_ID,
  );
}

function createBudgetEntity(overrides: Partial<{ id: string; categoryId: string; limitCents: number }> = {}): Budget {
  const timestamp = new Date('2026-12-01T12:00:00.000Z');
  return Budget.reconstitute(
    {
      userId: TEST_USER_ID,
      categoryId: overrides.categoryId ?? ROOT_CATEGORY_ID,
      yearMonth: '2026-12',
      limitCents: overrides.limitCents ?? 50000,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    overrides.id ?? BUDGET_ID,
  );
}

function createOverviewOutput(periodType: BudgetPeriodType, yearMonth: string): GetBudgetsOverviewUseCaseOutput {
  const timestamp = new Date('2026-12-01T12:00:00.000Z');
  const isCurrent = periodType === BudgetPeriodType.CURRENT;
  const isPast = periodType === BudgetPeriodType.PAST;

  const summary: GetBudgetsOverviewUseCaseOutput['summary'] = isCurrent
    ? {
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT,
        operationalBalanceCents: 150000,
        reserveBalanceCents: 20000,
        totalBudgetedCents: 70000,
        pendingExpensesCents: 12000,
        unspentBudgetsCents: 70000,
        committedTotalCents: 82000,
        safeToSpendCents: 68000,
        pendingIncomeCents: 40000,
        projectedSafeToSpendCents: 108000,
      }
    : isPast
      ? {
          object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_PAST,
          totalBudgetedCents: 50000,
          totalSpentEffectiveCents: 40000,
          totalCommittedPendingCents: 0,
          totalConsumedCents: 40000,
          totalRemainingCents: 10000,
          totalExceededCents: 0,
          netVarianceCents: 10000,
          budgetsCount: 2,
          exceededBudgetsCount: 0,
        }
      : {
          object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_FUTURE,
          totalBudgetedCents: 50000,
          unspentBudgetsCents: 45000,
          pendingExpensesCents: 5000,
          plannedOutflowCents: 50000,
          pendingIncomeCents: 300000,
          plannedBalanceCents: 250000,
        };

  return {
    object: RESPONSE_OBJECT_TYPES.BUDGET_OVERVIEW,
    yearMonth,
    periodType,
    calendar: {
      timezone: 'America/Sao_Paulo',
      referenceDate: '2026-12-03',
      daysInMonth: 31,
      dayOfMonth: isCurrent ? 3 : isPast ? 30 : 0,
      remainingDays: isCurrent ? 29 : 0,
      timeElapsedRatio: isCurrent ? 0.0968 : isPast ? 1 : 0,
    },
    summary,
    items: [
      {
        object: RESPONSE_OBJECT_TYPES.BUDGET_ITEM,
        id: BUDGET_ID,
        categoryId: ROOT_CATEGORY_ID,
        yearMonth,
        limitCents: 50000,
        spentEffectiveCents: 0,
        committedPendingCents: 0,
        consumedTotalCents: 0,
        remainingCents: 50000,
        exceededCents: 0,
        consumedRatio: 0,
        status: BudgetPacingStatus.ON_TRACK,
        dailyAllowanceCents: isCurrent ? 1724 : null,
        transactionCount: 0,
        averageTicketCents: 0,
        subcategoriesAllocatedCents: 5000,
        subcategoriesUnallocatedCents: 45000,
        category: {
          id: ROOT_CATEGORY_ID,
          displayName: 'Alimentação',
          colorToken: ColorToken.ORANGE,
          iconKey: IconKey.UTENSILS,
          isArchived: false,
          parent: null,
        },
        subcategories: [
          {
            object: RESPONSE_OBJECT_TYPES.BUDGET_ITEM,
            id: SUB_BUDGET_ID,
            categoryId: SUBCATEGORY_ID,
            yearMonth,
            limitCents: 5000,
            spentEffectiveCents: 0,
            committedPendingCents: 0,
            consumedTotalCents: 0,
            remainingCents: 5000,
            exceededCents: 0,
            consumedRatio: 0,
            status: BudgetPacingStatus.ON_TRACK,
            dailyAllowanceCents: isCurrent ? 172 : null,
            transactionCount: 0,
            averageTicketCents: 0,
            subcategoriesAllocatedCents: null,
            subcategoriesUnallocatedCents: null,
            category: {
              id: SUBCATEGORY_ID,
              displayName: 'Energéticos',
              colorToken: ColorToken.AMBER,
              iconKey: IconKey.UTENSILS,
              isArchived: false,
              parent: {
                id: ROOT_CATEGORY_ID,
                displayName: 'Alimentação',
                colorToken: ColorToken.ORANGE,
                iconKey: IconKey.UTENSILS,
                isArchived: false,
              },
            },
            subcategories: [],
            createdAt: timestamp,
            updatedAt: timestamp,
          },
        ],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
  };
}
