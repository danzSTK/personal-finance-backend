import { AuthThrottle } from '@/common/decorators/auth-throttle-profile.decorator';
import { AUTH_CONSTANTS } from '@/common/models/constants/auth.constants';
import throttleConfig, { DEFAULT_THROTTLER_NAME } from '@/config/throttle.config';
import { AuthThrottlerGuard } from '@/shared/guards/auth-throttler.guard';
import { type ConfigType } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Throttle, type ThrottlerOptions, type ThrottlerStorage } from '@nestjs/throttler';
import { type ExecutionContext } from '@nestjs/common';

class ProbeController {
  @AuthThrottle('signin')
  signIn(this: void): void {}

  @AuthThrottle('signup')
  signUp(this: void): void {}

  @Throttle({ default: { ttl: 30000, limit: 7 } })
  routeWithOwnThrottle(this: void): void {}

  plain(this: void): void {}
}

describe('AuthThrottlerGuard', () => {
  const defaultTtl = 60000;
  const defaultLimit = 20;
  const configured: ConfigType<typeof throttleConfig> = {
    default: { ttl: defaultTtl, limit: defaultLimit },
    auth: {
      signin: { ttl: 1111, limit: 1, blockDuration: 2222 },
      signup: { ttl: 3333, limit: 2, blockDuration: 4444 },
    },
  };
  let increment: jest.Mock;

  const buildGuard = async (settings: ConfigType<typeof throttleConfig>, extraThrottlers: ThrottlerOptions[] = []) => {
    const storage = { increment } as unknown as ThrottlerStorage;
    const guard = new AuthThrottlerGuard(
      { throttlers: [{ name: DEFAULT_THROTTLER_NAME, ttl: defaultTtl, limit: defaultLimit }, ...extraThrottlers] },
      storage,
      new Reflector(),
      settings,
    );
    await guard.onModuleInit();

    return guard;
  };

  const contextFor = (handler: () => void): ExecutionContext =>
    ({
      getHandler: () => handler,
      getClass: () => ProbeController,
      switchToHttp: () => ({
        getRequest: () => ({ ip: '203.0.113.10', headers: {} }),
        getResponse: () => ({ header: jest.fn() }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    increment = jest.fn().mockResolvedValue({
      totalHits: 1,
      timeToExpire: 1,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
  });

  it('applies the configured sign-in profile instead of the code constants', async () => {
    const guard = await buildGuard(configured);

    await expect(guard.canActivate(contextFor(ProbeController.prototype.signIn))).resolves.toBe(true);

    expect(increment).toHaveBeenCalledWith(expect.any(String), 1111, 1, 2222, 'default');
  });

  it('applies the configured sign-up profile independently from sign-in', async () => {
    const guard = await buildGuard(configured);

    await guard.canActivate(contextFor(ProbeController.prototype.signUp));

    expect(increment).toHaveBeenCalledWith(expect.any(String), 3333, 2, 4444, 'default');
  });

  it('keeps the code defaults when the configuration resolves to them', async () => {
    const guard = await buildGuard({
      ...configured,
      auth: {
        signin: { ...AUTH_CONSTANTS.throttles.signin },
        signup: { ...AUTH_CONSTANTS.throttles.signup },
      },
    });

    await guard.canActivate(contextFor(ProbeController.prototype.signIn));
    await guard.canActivate(contextFor(ProbeController.prototype.signUp));

    const { signin, signup } = AUTH_CONSTANTS.throttles;
    expect(increment).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      signin.ttl,
      signin.limit,
      signin.blockDuration,
      'default',
    );
    expect(increment).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      signup.ttl,
      signup.limit,
      signup.blockDuration,
      'default',
    );
  });

  it('does not touch routes without a profile', async () => {
    const guard = await buildGuard(configured);

    await guard.canActivate(contextFor(ProbeController.prototype.plain));
    await guard.canActivate(contextFor(ProbeController.prototype.routeWithOwnThrottle));

    expect(increment).toHaveBeenNthCalledWith(1, expect.any(String), defaultTtl, defaultLimit, defaultTtl, 'default');
    expect(increment).toHaveBeenNthCalledWith(2, expect.any(String), 30000, 7, 30000, 'default');
  });

  it('only overrides the default throttler, leaving other named throttlers untouched', async () => {
    const guard = await buildGuard(configured, [{ name: 'burst', ttl: 5000, limit: 3 }]);

    await guard.canActivate(contextFor(ProbeController.prototype.signIn));

    expect(increment).toHaveBeenCalledWith(expect.any(String), 1111, 1, 2222, 'default');
    expect(increment).toHaveBeenCalledWith(expect.any(String), 5000, 3, 5000, 'burst');
    expect(increment).toHaveBeenCalledTimes(2);
  });
});
