import { Email } from '@/common/domain/value-objects/email.value-object';
import { AppExceptionFilter } from '@/common/filters';
import { UserStatus } from '@/common/models/enums';
import { createValidationException } from '@/common/validation';
import { UserNotFoundError } from '@/modules/users/application/errors';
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

const TEST_USER_ID = '7959495d-7c8a-451d-b308-da032c20e615';

let currentTestUser: User;

class TestSessionGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const httpRequest = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: User;
    }>();

    if (httpRequest.headers.authorization !== 'Bearer changelog-seen-test') {
      throw new UnauthorizedException('Session is missing or invalid.');
    }

    httpRequest.user = currentTestUser;
    return true;
  }
}

describe('User changelog seen HTTP contract (e2e)', () => {
  let app: INestApplication;
  const getUserProfileExecute = jest.fn<
    ReturnType<GetUserProfileUseCase['execute']>,
    Parameters<GetUserProfileUseCase['execute']>
  >();
  const markChangelogSeenExecute = jest.fn<
    ReturnType<MarkChangelogSeenUseCase['execute']>,
    Parameters<MarkChangelogSeenUseCase['execute']>
  >();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        { provide: CheckUsernameAvailabilityUseCase, useValue: { execute: jest.fn() } },
        { provide: GetUserProfileUseCase, useValue: { execute: getUserProfileExecute } },
        { provide: MarkChangelogSeenUseCase, useValue: { execute: markChangelogSeenExecute } },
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
    currentTestUser = createTestUser(null);
    getUserProfileExecute.mockImplementation(({ user }) =>
      Promise.resolve({
        user,
        avatarUrl: null,
      }),
    );
    markChangelogSeenExecute.mockResolvedValue({
      lastChangelogSeenAt: new Date('2026-09-01T14:30:00.000Z'),
    });
  });

  it('rejects unauthenticated requests to POST /users/me/changelog-seen with 401', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    const response = await request(httpServer).post('/users/me/changelog-seen').expect(401);

    expect(response.body).toEqual(
      expect.objectContaining({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        path: '/users/me/changelog-seen',
      }),
    );
    expect(markChangelogSeenExecute).not.toHaveBeenCalled();
  });

  it('exposes lastChangelogSeenAt as null or ISO string in GET /users/me', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    const initialResponse = await request(httpServer)
      .get('/users/me')
      .set('Authorization', 'Bearer changelog-seen-test')
      .expect(200);

    expect(initialResponse.body).toEqual(
      expect.objectContaining({
        id: TEST_USER_ID,
        lastChangelogSeenAt: null,
      }),
    );

    const seenAt = new Date('2026-09-01T14:30:00.000Z');
    currentTestUser = createTestUser(seenAt);

    const updatedResponse = await request(httpServer)
      .get('/users/me')
      .set('Authorization', 'Bearer changelog-seen-test')
      .expect(200);

    expect(updatedResponse.body).toEqual(
      expect.objectContaining({
        id: TEST_USER_ID,
        lastChangelogSeenAt: seenAt.toISOString(),
      }),
    );
  });

  it('marks the changelog as seen on POST /users/me/changelog-seen and returns 200', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    const response = await request(httpServer)
      .post('/users/me/changelog-seen')
      .set('Authorization', 'Bearer changelog-seen-test')
      .expect(200);

    expect(response.body).toEqual({
      object: 'user.changelog_seen',
      lastChangelogSeenAt: '2026-09-01T14:30:00.000Z',
    });
    expect(markChangelogSeenExecute).toHaveBeenCalledWith({ userId: TEST_USER_ID });
  });

  it('returns 404 USER_NOT_FOUND when the authenticated user no longer exists', async () => {
    markChangelogSeenExecute.mockRejectedValueOnce(new UserNotFoundError());
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    const response = await request(httpServer)
      .post('/users/me/changelog-seen')
      .set('Authorization', 'Bearer changelog-seen-test')
      .expect(404);

    expect(response.body).toEqual(
      expect.objectContaining({
        statusCode: 404,
        code: 'USER_NOT_FOUND',
        path: '/users/me/changelog-seen',
      }),
    );
  });
});

function createTestUser(lastChangelogSeenAt: Date | null): User {
  const createdAt = new Date('2026-08-01T10:00:00.000Z');
  return User.reconstitute(
    {
      email: Email.reconstitute('daniel@example.com'),
      userName: null,
      firstName: 'Daniel',
      lastName: 'Silva',
      status: UserStatus.ACTIVE,
      avatarAssetId: null,
      credentialVersion: 1,
      lastChangelogSeenAt,
      createdAt,
      updatedAt: lastChangelogSeenAt ?? createdAt,
      authProviders: [],
    },
    TEST_USER_ID,
  );
}
