import { LocalAuthGuard } from '@/modules/auth/infrastructure/guards/local-auth.guard';
import { ExecutionContext, BadRequestException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

describe('LocalAuthGuard', () => {
  let guard: LocalAuthGuard;
  let passportCanActivate: jest.SpyInstance;

  const createContext = (body: unknown) => {
    const request = { body };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    return { request, context };
  };

  const validationFieldErrors = async (body: unknown) => {
    const { context } = createContext(body);
    const error: unknown = await guard.canActivate(context).then(
      () => null,
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(BadRequestException);

    return (error as BadRequestException).getResponse();
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    guard = new LocalAuthGuard();
    passportCanActivate = jest
      .spyOn(AuthGuard('local').prototype as { canActivate: () => Promise<boolean> }, 'canActivate')
      .mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('canActivate', () => {
    it('delegates to passport with the normalized body when the body is valid', async () => {
      const { request, context } = createContext({ email: '  User@Example.com ', password: 'SenhaQa123' });

      await expect(guard.canActivate(context)).resolves.toBe(true);

      expect(passportCanActivate).toHaveBeenCalledTimes(1);
      expect(request.body).toMatchObject({ email: 'user@example.com', password: 'SenhaQa123' });
    });

    it('does not apply the UTF-8 byte limit, keeping the generic 401 for oversized passwords', async () => {
      const { context } = createContext({ email: 'user@example.com', password: 'é'.repeat(40) });

      await expect(guard.canActivate(context)).resolves.toBe(true);

      expect(passportCanActivate).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['email number', { email: 123, password: 'x' }, 'email'],
      ['email array', { email: ['a@b.com'], password: 'x' }, 'email'],
      ['email object', { email: { a: 1 }, password: 'x' }, 'email'],
      ['email missing', { password: 'x' }, 'email'],
      ['password object', { email: 'user@example.com', password: { a: 1 } }, 'password'],
      ['password number', { email: 'user@example.com', password: 123 }, 'password'],
      ['password array', { email: 'user@example.com', password: ['x'] }, 'password'],
      ['password missing', { email: 'user@example.com' }, 'password'],
    ])('rejects %s with the global validation contract before passport', async (_name, body, field) => {
      const response = await validationFieldErrors(body);

      expect(response).toMatchObject({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: { fields: expect.arrayContaining([expect.objectContaining({ field })]) as unknown[] },
      });
      expect(passportCanActivate).not.toHaveBeenCalled();
    });

    it.each([[undefined], [null], [{}], [[]]])('rejects an empty or non-object body (%j)', async body => {
      await validationFieldErrors(body);

      expect(passportCanActivate).not.toHaveBeenCalled();
    });

    it('rejects unknown properties like the global pipe', async () => {
      const response = await validationFieldErrors({ email: 'user@example.com', password: 'x', role: 'admin' });

      expect(response).toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(passportCanActivate).not.toHaveBeenCalled();
    });

    it('returns the same body for an invalid password regardless of the email', async () => {
      const first = await validationFieldErrors({ email: 'exists@example.com', password: { a: 1 } });
      const second = await validationFieldErrors({ email: 'missing@example.com', password: { a: 1 } });

      expect(first).toEqual(second);
    });
  });
});
