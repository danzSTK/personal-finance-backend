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
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';
import {
  CategoryErrorCodes,
  CategoryHasActiveSubcategoriesError,
  CategoryHasBudgetsError,
  CategoryHasSubcategoriesError,
  CategoryHierarchyDepthExceededError,
  CategoryMergeBudgetConflictError,
  CategoryMergeBudgetLimitExceededError,
  CategoryMoveBudgetLimitExceededError,
  CategoryParentArchivedError,
  CategoryParentNotFoundError,
  CategoryParentTypeMismatchError,
} from '@/modules/categories/application/errors';
import {
  TransactionTypeDoesNotSupportAttachmentsError,
  TransactionAttachmentLimitExceededError,
  InvalidAttachmentPositionError,
} from '@/modules/transactions/domain/errors';
import {
  AccountAmountLimitExceededError,
  BalanceAdjustmentNoDifferenceError,
  TransactionAttachmentNotFoundError,
  UnsupportedAttachmentFileError,
  AttachmentFileTooLargeError,
  AttachmentDimensionsExceededError,
} from '@/modules/transactions/application/errors';
import createError from 'http-errors';
import { AppExceptionFilter } from '@/common/filters/app-exception.filter';
import {
  CurrentPasswordInvalidError,
  PasswordChangeBlockedError,
  PasswordChangeStateUnavailableError,
} from '@/modules/auth/application/errors';
import { ArgumentsHost, BadRequestException, HttpException, Logger, ServiceUnavailableException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { MailError } from '@/shared/mail/errors';
import { OperationalAlertService } from '@/shared/observability/alerts/operational-alert.service';
import {
  ObservabilityLogEvents,
  OperationalAlertKeys,
  OperationalAlertSeverities,
  UNMATCHED_ROUTE,
} from '@/shared/observability/constants/observability.constants';
import { PasswordByteLimitExceededError } from '@/common/domain/errors';
import {
  FiscalNoteAlreadyImportedError,
  FiscalNoteCancelledOrDeniedError,
  FiscalNoteNotFoundError,
  FiscalNoteParseFailedError,
  FiscalNoteRateLimitExceededError,
  FiscalNoteResponseTooLargeError,
  FiscalNoteSefazNotFoundError,
  SefazTemporarilyUnavailableError,
  SefazTimeoutError,
  TransactionAlreadyHasFiscalNoteError,
} from '@/modules/fiscal-notes/application/errors';
import { FiscalNoteErrorCodes } from '@/modules/fiscal-notes/domain/constants/fiscal-notes.constants';
import {
  FiscalNoteHomologationNotAllowedError,
  FiscalNoteInvalidInputError,
  FiscalNoteUnsupportedUfError,
  InvalidFiscalNoteError,
} from '@/modules/fiscal-notes/domain/errors';
import { AggregateAmountOutOfRangeError } from '@/shared/application';
import { DomainError } from '@/shared/domain';

describe('AppExceptionFilter', () => {
  const request = {
    method: 'POST',
    originalUrl: '/auth/password/change',
    url: '/auth/password/change',
  };
  let response: {
    status: jest.Mock;
    setHeader: jest.Mock;
    json: jest.Mock;
  };
  let host: ArgumentsHost;

  beforeEach(() => {
    response = {
      status: jest.fn(),
      setHeader: jest.fn(),
      json: jest.fn(),
    };
    response.status.mockReturnValue(response);
    host = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
        getNext: jest.fn(),
      }),
    } as unknown as ArgumentsHost;
  });

  describe('catch', () => {
    it('serializes retry details and writes the Retry-After header', () => {
      const filter = new AppExceptionFilter();

      filter.catch(new PasswordChangeBlockedError(61), host);

      expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '61');
      expect(response.status).toHaveBeenCalledWith(429);
      expect(response.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 429,
          code: 'PASSWORD_CHANGE_BLOCKED',
          details: {
            retryAfterSeconds: 61,
          },
        }),
      );
    });

    it('maps the wrong current password to forbidden without Retry-After', () => {
      const filter = new AppExceptionFilter();

      filter.catch(new CurrentPasswordInvalidError(), host);

      expect(response.setHeader).not.toHaveBeenCalled();
      expect(response.status).toHaveBeenCalledWith(403);
    });

    it('maps unavailable operational state to service unavailable', () => {
      const filter = new AppExceptionFilter();

      filter.catch(new PasswordChangeStateUnavailableError(), host);

      expect(response.status).toHaveBeenCalledWith(503);
    });

    it('maps the internal password byte limit error without exposing input data', () => {
      const filter = new AppExceptionFilter();

      filter.catch(new PasswordByteLimitExceededError(), host);

      expect(response.status).toHaveBeenCalledWith(400);
      expect(response.json).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'PASSWORD_BYTE_LIMIT_EXCEEDED',
          details: null,
        }),
      );
    });

    it('maps missing provider template configuration to an internal error', () => {
      const filter = new AppExceptionFilter();

      filter.catch(MailError.templateMappingMissing('welcome-email', 1), host);

      expect(response.status).toHaveBeenCalledWith(500);
      expect(response.json).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'MAIL_TEMPLATE_MAPPING_MISSING',
        }),
      );
    });

    it('maps transaction attachment domain and application errors to their respective HTTP statuses', () => {
      const filter = new AppExceptionFilter();
      filter.catch(new TransactionTypeDoesNotSupportAttachmentsError(), host);
      expect(response.status).toHaveBeenCalledWith(409);

      filter.catch(new TransactionAttachmentLimitExceededError(), host);
      expect(response.status).toHaveBeenCalledWith(409);

      filter.catch(new TransactionAttachmentNotFoundError(), host);
      expect(response.status).toHaveBeenCalledWith(404);

      filter.catch(new InvalidAttachmentPositionError(), host);
      expect(response.status).toHaveBeenCalledWith(400);

      filter.catch(new UnsupportedAttachmentFileError(), host);
      expect(response.status).toHaveBeenCalledWith(415);

      filter.catch(new AttachmentFileTooLargeError(), host);
      expect(response.status).toHaveBeenCalledWith(413);

      filter.catch(new AttachmentDimensionsExceededError(), host);
      expect(response.status).toHaveBeenCalledWith(422);
    });

    it('maps balance adjustment no difference error to conflict', () => {
      const filter = new AppExceptionFilter();

      filter.catch(new BalanceAdjustmentNoDifferenceError(), host);

      expect(response.status).toHaveBeenCalledWith(409);
      expect(response.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 409,
          code: 'BALANCE_ADJUSTMENT_NO_DIFFERENCE',
          details: null,
        }),
      );
    });

    it.each([
      ['ACCOUNT_AMOUNT_LIMIT_EXCEEDED', () => new AccountAmountLimitExceededError()],
      ['AGGREGATE_AMOUNT_OUT_OF_RANGE', () => new AggregateAmountOutOfRangeError()],
    ])('maps %s to 422 with null details and never raises a CRITICAL alert', (code, buildError) => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const notify = jest.fn();
      const filter = new AppExceptionFilter({ notify } as unknown as OperationalAlertService);

      filter.catch(buildError(), host);

      expect(response.status).toHaveBeenCalledWith(422);
      expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 422, code, details: null }));
      expect(notify).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();

      errorSpy.mockRestore();
    });

    it('logs UNHANDLED_HTTP_EXCEPTION without req.body and triggers CRITICAL alert for 500 errors', () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const notify = jest.fn();
      const filter = new AppExceptionFilter({ notify } as unknown as OperationalAlertService);

      const detailedRequest = {
        method: 'POST',
        id: 'req-500-1',
        originalUrl: '/transactions/550e8400-e293-41d4-a716-446655440000?token=secret',
        url: '/transactions/550e8400-e293-41d4-a716-446655440000?token=secret',
        body: { password: 'should-never-be-logged' },
      };
      const localHost = {
        switchToHttp: () => ({
          getRequest: () => detailedRequest,
          getResponse: () => response,
          getNext: jest.fn(),
        }),
      } as unknown as ArgumentsHost;

      filter.catch(new Error('Database exploded'), localHost);

      expect(response.status).toHaveBeenCalledWith(500);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          event: ObservabilityLogEvents.UNHANDLED_HTTP_EXCEPTION,
          method: 'POST',
          route: UNMATCHED_ROUTE,
          statusCode: 500,
          errorCode: 'INTERNAL_SERVER_ERROR',
          requestId: 'req-500-1',
        }),
      );
      expect(errorSpy.mock.calls[0][0]).not.toHaveProperty('body');
      expect(notify).toHaveBeenCalledWith({
        alertKey: OperationalAlertKeys.http500('POST', UNMATCHED_ROUTE),
        event: ObservabilityLogEvents.UNHANDLED_HTTP_EXCEPTION,
        severity: OperationalAlertSeverities.CRITICAL,
        title: 'Erro interno inesperado na API (500)',
        summary: `POST ${UNMATCHED_ROUTE} falhou com erro inesperado.`,
        requestId: 'req-500-1',
        metadata: {
          method: 'POST',
          route: UNMATCHED_ROUTE,
          statusCode: 500,
        },
      });

      errorSpy.mockRestore();
    });

    it('uses express route path when available and handles non-Error throws safely', () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const notify = jest.fn();
      const filter = new AppExceptionFilter({ notify } as unknown as OperationalAlertService);

      const routedRequest = {
        method: 'GET',
        baseUrl: '/accounts',
        route: { path: '/:id' },
        originalUrl: '/accounts/123',
        url: '/accounts/123',
      };
      const localHost = {
        switchToHttp: () => ({
          getRequest: () => routedRequest,
          getResponse: () => response,
          getNext: jest.fn(),
        }),
      } as unknown as ArgumentsHost;

      filter.catch('unexpected string error', localHost);

      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({
          alertKey: OperationalAlertKeys.http500('GET', '/accounts/:id'),
        }),
      );
      expect(errorSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          error: {
            type: 'UnknownError',
            message: 'Non-Error exception thrown',
          },
        }),
      );
      expect(errorSpy.mock.calls[0][0]).not.toHaveProperty('err');

      errorSpy.mockRestore();
    });

    it('serializes QueryFailedError without leaking query, parameters, or driverError PII', () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const notify = jest.fn();
      const filter = new AppExceptionFilter({ notify } as unknown as OperationalAlertService);

      const queryError = Object.assign(new Error('duplicate key value violates unique constraint "UQ_users_email"'), {
        name: 'QueryFailedError',
        query: 'INSERT INTO "users" ("email", "cpf") VALUES ($1, $2)',
        parameters: ['user@example.com', '12345678901'],
        driverError: {
          code: '23505',
          constraint: 'UQ_users_email',
          detail: 'Key (email)=(user@example.com) already exists.',
        },
      });

      const routedRequest = {
        method: 'POST',
        id: 'req-db-500',
        originalUrl: '/auth/signup',
        url: '/auth/signup',
      };
      const localHost = {
        switchToHttp: () => ({
          getRequest: () => routedRequest,
          getResponse: () => response,
          getNext: jest.fn(),
        }),
      } as unknown as ArgumentsHost;

      filter.catch(queryError, localHost);

      expect(response.status).toHaveBeenCalledWith(500);
      expect(errorSpy).toHaveBeenCalledTimes(1);

      const loggedPayload = errorSpy.mock.calls[0][0] as Record<string, unknown>;
      expect(loggedPayload).toMatchObject({
        event: ObservabilityLogEvents.UNHANDLED_HTTP_EXCEPTION,
        method: 'POST',
        route: UNMATCHED_ROUTE,
        statusCode: 500,
        errorCode: 'INTERNAL_SERVER_ERROR',
        requestId: 'req-db-500',
        error: {
          type: 'QueryFailedError',
          code: '23505',
          constraint: 'UQ_users_email',
          message: 'Database query failed',
        },
      });
      expect(loggedPayload).not.toHaveProperty('err');
      expect(loggedPayload.error).not.toHaveProperty('query');
      expect(loggedPayload.error).not.toHaveProperty('parameters');
      expect(loggedPayload.error).not.toHaveProperty('driverError');

      const serialized = JSON.stringify(loggedPayload);
      expect(serialized).not.toContain('user@example.com');
      expect(serialized).not.toContain('12345678901');
      expect(serialized).not.toContain('INSERT INTO');

      errorSpy.mockRestore();
    });

    it('does not trigger operational alerts for 4xx HttpExceptions', () => {
      const notify = jest.fn();
      const filter = new AppExceptionFilter({ notify } as unknown as OperationalAlertService);

      filter.catch(new BadRequestException('Invalid payload'), host);

      expect(response.status).toHaveBeenCalledWith(400);
      expect(notify).not.toHaveBeenCalled();
    });

    describe('client errors raised before routing (http-errors contract)', () => {
      let errorSpy: jest.SpyInstance;
      let notify: jest.Mock;
      let filter: AppExceptionFilter;

      beforeEach(() => {
        errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
        notify = jest.fn();
        filter = new AppExceptionFilter({ notify } as unknown as OperationalAlertService);
      });

      afterEach(() => {
        errorSpy.mockRestore();
      });

      it.each([
        [413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.'],
        [415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported request body encoding or charset.'],
        [400, 'BAD_REQUEST', 'Malformed request.'],
        [429, 'TOO_MANY_REQUESTS', 'Malformed request.'],
      ])('maps exposed %i to %s with a fixed message, no log and no alert', (status, code, message) => {
        filter.catch(createError(status, 'sensitive raw parser detail'), host);

        expect(response.status).toHaveBeenCalledWith(status);
        expect(response.json).toHaveBeenCalledWith(
          expect.objectContaining({ statusCode: status, code, message, details: null }),
        );
        expect(JSON.stringify(response.json.mock.calls[0])).not.toContain('sensitive raw parser detail');
        expect(notify).not.toHaveBeenCalled();
        expect(errorSpy).not.toHaveBeenCalled();
      });

      it('accepts the statusCode property when status is absent', () => {
        filter.catch({ statusCode: 413, expose: true }, host);

        expect(response.status).toHaveBeenCalledWith(413);
        expect(notify).not.toHaveBeenCalled();
      });

      it('falls back to BAD_REQUEST when the 4xx status has no HttpStatus name', () => {
        filter.catch({ status: 499, expose: true }, host);

        expect(response.status).toHaveBeenCalledWith(499);
        expect(response.json).toHaveBeenCalledWith(
          expect.objectContaining({ statusCode: 499, code: 'BAD_REQUEST', message: 'Malformed request.' }),
        );
      });

      it.each([
        ['4xx without expose', { status: 400 }],
        ['4xx with expose false', { status: 415, expose: false }],
        ['5xx exposed', { status: 503, expose: true }],
        ['non-integer status', { status: '415', expose: true }],
        ['status below 400', { status: 302, expose: true }],
        ['status above 499', { status: 500, expose: true }],
      ])('keeps the 500 contract with alert for %s', (_label, exception) => {
        filter.catch(Object.assign(new Error('boom'), exception), host);

        expect(response.status).toHaveBeenCalledWith(500);
        expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'INTERNAL_SERVER_ERROR' }));
        expect(notify).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledTimes(1);
      });
    });

    it('uses UNMATCHED_ROUTE for log and alertKey when no route matched, ignoring the raw path', () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const notify = jest.fn();
      const filter = new AppExceptionFilter({ notify } as unknown as OperationalAlertService);
      const unmatchedRequest = { method: 'POST', originalUrl: '/x1?a=1', url: '/x1?a=1' };
      const localHost = {
        switchToHttp: () => ({
          getRequest: () => unmatchedRequest,
          getResponse: () => response,
          getNext: jest.fn(),
        }),
      } as unknown as ArgumentsHost;

      filter.catch(new Error('boom'), localHost);

      expect(errorSpy).toHaveBeenCalledWith(expect.objectContaining({ route: UNMATCHED_ROUTE }));
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({ alertKey: `api:http-500:POST:${UNMATCHED_ROUTE}` }),
      );
      expect(JSON.stringify(notify.mock.calls[0])).not.toContain('/x1');

      errorSpy.mockRestore();
    });

    it('propagates ApplicationError details for FiscalNoteAlreadyImportedError and TransactionAlreadyHasFiscalNoteError (409)', () => {
      const filter = new AppExceptionFilter();

      filter.catch(new FiscalNoteAlreadyImportedError('tx-existing', 'fn-existing'), host);

      expect(response.setHeader).not.toHaveBeenCalled();
      expect(response.status).toHaveBeenCalledWith(409);
      expect(response.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 409,
          code: FiscalNoteErrorCodes.FISCAL_NOTE_ALREADY_IMPORTED,
          details: {
            existingTransactionId: 'tx-existing',
            existingFiscalNoteId: 'fn-existing',
          },
        }),
      );

      filter.catch(new TransactionAlreadyHasFiscalNoteError('fn-attached'), host);

      expect(response.status).toHaveBeenCalledWith(409);
      expect(response.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 409,
          code: FiscalNoteErrorCodes.TRANSACTION_ALREADY_HAS_FISCAL_NOTE,
          details: {
            existingFiscalNoteId: 'fn-attached',
          },
        }),
      );
    });

    it('sets Retry-After header for FiscalNoteRateLimitExceededError (429) and SefazTemporarilyUnavailableError (503)', () => {
      const filter = new AppExceptionFilter();

      filter.catch(new FiscalNoteRateLimitExceededError(42), host);

      expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '42');
      expect(response.status).toHaveBeenCalledWith(429);
      expect(response.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 429,
          code: FiscalNoteErrorCodes.FISCAL_NOTE_RATE_LIMIT_EXCEEDED,
          details: {
            retryAfterSeconds: 42,
          },
        }),
      );

      filter.catch(new SefazTemporarilyUnavailableError(120), host);

      expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '120');
      expect(response.status).toHaveBeenCalledWith(503);
      expect(response.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 503,
          code: FiscalNoteErrorCodes.SEFAZ_TEMPORARILY_UNAVAILABLE,
          details: {
            retryAfterSeconds: 120,
          },
        }),
      );
    });

    it('maps remaining fiscal note and transaction fiscal note error codes to expected HTTP statuses', () => {
      const filter = new AppExceptionFilter();
      class TransactionTypeDoesNotSupportFiscalNoteStubError extends DomainError {
        readonly code = 'TRANSACTION_TYPE_DOES_NOT_SUPPORT_FISCAL_NOTE';
        constructor() {
          super('Only EXPENSE transactions support fiscal notes.');
        }
      }
      const transactionTypeError = new TransactionTypeDoesNotSupportFiscalNoteStubError();

      const cases: Array<[unknown, number]> = [
        [new FiscalNoteInvalidInputError(), 400],
        [new InvalidFiscalNoteError('Invalid'), 400],
        [new FiscalNoteNotFoundError(), 404],
        [new FiscalNoteSefazNotFoundError(), 404],
        [transactionTypeError, 409],
        [new FiscalNoteUnsupportedUfError('35'), 422],
        [new FiscalNoteHomologationNotAllowedError(), 422],
        [new FiscalNoteCancelledOrDeniedError(), 422],
        [new FiscalNoteParseFailedError(), 502],
        [new FiscalNoteResponseTooLargeError(), 502],
        [new SefazTimeoutError(), 504],
      ];

      for (const [error, expectedStatus] of cases) {
        response.status.mockClear();
        filter.catch(error, host);
        expect(response.status).toHaveBeenCalledWith(expectedStatus);
      }
    });

    it('maps category hierarchy application errors to expected HTTP statuses', () => {
      const filter = new AppExceptionFilter();

      const cases: Array<[unknown, number, string]> = [
        [new CategoryParentNotFoundError(), 404, CategoryErrorCodes.CATEGORY_PARENT_NOT_FOUND],
        [new CategoryParentArchivedError(), 409, CategoryErrorCodes.CATEGORY_PARENT_ARCHIVED],
        [new CategoryParentTypeMismatchError(), 409, CategoryErrorCodes.CATEGORY_PARENT_TYPE_MISMATCH],
        [new CategoryHierarchyDepthExceededError(), 409, CategoryErrorCodes.CATEGORY_HIERARCHY_DEPTH_EXCEEDED],
        [new CategoryHasActiveSubcategoriesError(), 409, CategoryErrorCodes.CATEGORY_HAS_ACTIVE_SUBCATEGORIES],
        [new CategoryHasSubcategoriesError(), 409, CategoryErrorCodes.CATEGORY_HAS_SUBCATEGORIES],
      ];

      for (const [error, expectedStatus, expectedCode] of cases) {
        response.status.mockClear();
        response.json.mockClear();
        filter.catch(error, host);
        expect(response.status).toHaveBeenCalledWith(expectedStatus);
        expect(response.json).toHaveBeenCalledWith(
          expect.objectContaining({
            statusCode: expectedStatus,
            code: expectedCode,
          }),
        );
      }
    });

    it('maps all budget domain/application errors and category budget lifecycle errors to expected HTTP statuses and details', () => {
      const filter = new AppExceptionFilter();
      const parentConflict = {
        yearMonth: '2026-12',
        parentCategoryId: 'parent-1',
        parentLimitCents: 50000,
        projectedChildrenSumCents: 60000,
      };

      const cases: Array<[unknown, number, string, Record<string, unknown> | null]> = [
        [new InvalidBudgetError(), 400, BudgetErrorCodes.INVALID_BUDGET, null],
        [new BudgetCopySameMonthError(), 400, BudgetErrorCodes.BUDGET_COPY_SAME_MONTH, null],
        [new BudgetNotFoundError(), 404, BudgetErrorCodes.BUDGET_NOT_FOUND, null],
        [new BudgetCategoryNotFoundError(), 404, BudgetErrorCodes.BUDGET_CATEGORY_NOT_FOUND, null],
        [new BudgetAlreadyExistsError(), 409, BudgetErrorCodes.BUDGET_ALREADY_EXISTS, null],
        [new BudgetCategoryIneligibleError(), 409, BudgetErrorCodes.BUDGET_CATEGORY_INELIGIBLE, null],
        [new BudgetCategoryArchivedError(), 409, BudgetErrorCodes.BUDGET_CATEGORY_ARCHIVED, null],
        [
          new BudgetParentLimitExceededError({
            parentCategoryId: 'parent-1',
            parentLimitCents: 50000,
            currentChildrenSumCents: 30000,
            requestedLimitCents: 30000,
            availableForChildrenCents: 20000,
          }),
          409,
          BudgetErrorCodes.BUDGET_PARENT_LIMIT_EXCEEDED,
          {
            parentCategoryId: 'parent-1',
            parentLimitCents: 50000,
            currentChildrenSumCents: 30000,
            requestedLimitCents: 30000,
            availableForChildrenCents: 20000,
          },
        ],
        [
          new BudgetLimitBelowSubcategoriesSumError({
            childrenSumCents: 40000,
            requestedLimitCents: 30000,
            deficitCents: 10000,
          }),
          409,
          BudgetErrorCodes.BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM,
          {
            childrenSumCents: 40000,
            requestedLimitCents: 30000,
            deficitCents: 10000,
          },
        ],
        [new CategoryHasBudgetsError(3), 409, CategoryErrorCodes.CATEGORY_HAS_BUDGETS, { budgetsCount: 3 }],
        [new CategoryHasBudgetsError(), 409, CategoryErrorCodes.CATEGORY_HAS_BUDGETS, null],
        [
          new CategoryMergeBudgetConflictError(['2026-11', '2026-12']),
          409,
          CategoryErrorCodes.CATEGORY_MERGE_BUDGET_CONFLICT,
          { conflictingYearMonths: ['2026-11', '2026-12'] },
        ],
        [
          new CategoryMergeBudgetLimitExceededError([parentConflict]),
          409,
          CategoryErrorCodes.CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED,
          { conflicts: [parentConflict] },
        ],
        [
          new CategoryMoveBudgetLimitExceededError([parentConflict]),
          409,
          CategoryErrorCodes.CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED,
          { conflicts: [parentConflict] },
        ],
      ];

      for (const [error, expectedStatus, expectedCode, expectedDetails] of cases) {
        response.status.mockClear();
        response.json.mockClear();
        filter.catch(error, host);
        expect(response.status).toHaveBeenCalledWith(expectedStatus);
        expect(response.json).toHaveBeenCalledWith(
          expect.objectContaining({
            statusCode: expectedStatus,
            code: expectedCode,
            details: expectedDetails,
          }),
        );
      }
    });

    describe('database availability', () => {
      let errorSpy: jest.SpyInstance;
      let notify: jest.Mock;
      let filter: AppExceptionFilter;

      beforeEach(() => {
        errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
        notify = jest.fn();
        filter = new AppExceptionFilter({ notify } as unknown as OperationalAlertService);
      });

      afterEach(() => {
        errorSpy.mockRestore();
      });

      it.each([
        ['a pool connection timeout', new Error('timeout exceeded when trying to connect')],
        [
          'a QueryFailedError wrapping a connection refusal',
          new QueryFailedError(
            'SELECT 1',
            [],
            Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:5432'), { code: 'ECONNREFUSED' }),
          ),
        ],
        [
          'a cause chain ending in a terminated connection',
          new Error('wrapper', { cause: new Error('Connection terminated unexpectedly') }),
        ],
      ])('answers 503 DATABASE_UNAVAILABLE without log or alert for %s', (_label, error) => {
        filter.catch(error, host);

        expect(response.status).toHaveBeenCalledWith(503);
        expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '5');
        expect(response.json).toHaveBeenCalledWith(
          expect.objectContaining({
            statusCode: 503,
            code: 'DATABASE_UNAVAILABLE',
            message: 'Service temporarily unavailable.',
            details: null,
          }),
        );
        expect(errorSpy).not.toHaveBeenCalled();
        expect(notify).not.toHaveBeenCalled();
      });

      it('never exposes driver details in the 503 body', () => {
        filter.catch(
          new QueryFailedError(
            'SELECT 1',
            [],
            Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:5432'), { code: 'ECONNREFUSED' }),
          ),
          host,
        );

        const body = JSON.stringify((response.json.mock.calls[0] as unknown[])[0]);
        expect(body).not.toContain('10.0.0.5');
        expect(body).not.toContain('ECONNREFUSED');
      });

      it('keeps 57014 (statement_timeout) as 500 with log and CRITICAL alert', () => {
        const slowQuery = new QueryFailedError(
          'SELECT pg_sleep(60)',
          [],
          Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' }),
        );

        filter.catch(slowQuery, host);

        expect(response.status).toHaveBeenCalledWith(500);
        expect(response.setHeader).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(notify).toHaveBeenCalledWith(expect.objectContaining({ severity: OperationalAlertSeverities.CRITICAL }));
      });

      it('keeps ordinary query failures as 500', () => {
        filter.catch(
          new QueryFailedError('INSERT', [], Object.assign(new Error('duplicate key'), { code: '23505' })),
          host,
        );

        expect(response.status).toHaveBeenCalledWith(500);
        expect(notify).toHaveBeenCalledTimes(1);
      });
    });

    describe('HttpException bodies with a non textual error', () => {
      it('maps a Terminus style ServiceUnavailableException to 503 SERVICE_UNAVAILABLE without crashing or leaking details', () => {
        const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
        const notify = jest.fn();
        const filter = new AppExceptionFilter({ notify } as unknown as OperationalAlertService);
        const terminusBody = {
          status: 'error',
          info: {},
          error: { postgres: { status: 'down', message: 'connect ECONNREFUSED 10.0.0.5:5432' } },
          details: { postgres: { status: 'down', message: 'connect ECONNREFUSED 10.0.0.5:5432' } },
        };

        filter.catch(new ServiceUnavailableException(terminusBody), host);

        expect(response.status).toHaveBeenCalledWith(503);
        expect(response.json).toHaveBeenCalledWith(
          expect.objectContaining({ statusCode: 503, code: 'SERVICE_UNAVAILABLE', details: null }),
        );
        expect(JSON.stringify((response.json.mock.calls[0] as unknown[])[0])).not.toContain('10.0.0.5');
        expect(errorSpy).not.toHaveBeenCalled();
        expect(notify).not.toHaveBeenCalled();
        errorSpy.mockRestore();
      });

      it('uses the HTTP status code when error is an object on any status', () => {
        const filter = new AppExceptionFilter();

        filter.catch(new HttpException({ error: { nested: true }, message: 'Nope' }, 409), host);

        expect(response.status).toHaveBeenCalledWith(409);
        expect(response.json).toHaveBeenCalledWith(
          expect.objectContaining({ statusCode: 409, code: 'CONFLICT', message: 'Nope' }),
        );
      });

      it('keeps a textual error as the code source', () => {
        const filter = new AppExceptionFilter();

        filter.catch(new ServiceUnavailableException('Try later'), host);

        expect(response.json).toHaveBeenCalledWith(
          expect.objectContaining({ code: 'SERVICE_UNAVAILABLE', message: 'Try later' }),
        );
      });
    });
  });
});
