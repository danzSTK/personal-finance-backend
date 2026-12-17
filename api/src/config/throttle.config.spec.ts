import { AUTH_CONSTANTS } from '@/common/models/constants/auth.constants';
import throttleConfig from '@/config/throttle.config';

describe('throttleConfig auth profiles', () => {
  const envKeys = [
    'THROTTLE_AUTH_SIGNIN_TTL',
    'THROTTLE_AUTH_SIGNIN_LIMIT',
    'THROTTLE_AUTH_SIGNIN_BLOCKED_TTL',
    'THROTTLE_AUTH_SIGNUP_TTL',
    'THROTTLE_AUTH_SIGNUP_LIMIT',
    'THROTTLE_AUTH_SIGNUP_BLOCKED_TTL',
  ] as const;
  const original = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));

  beforeEach(() => {
    envKeys.forEach(key => delete process.env[key]);
  });

  afterAll(() => {
    envKeys.forEach(key => {
      if (original[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = original[key];
      }
    });
  });

  it('falls back to the AUTH_CONSTANTS defaults when no variable is set', () => {
    const { auth } = throttleConfig();

    expect(auth.signin).toEqual(AUTH_CONSTANTS.throttles.signin);
    expect(auth.signup).toEqual(AUTH_CONSTANTS.throttles.signup);
  });

  it('reads each profile and field from its own variable, in milliseconds', () => {
    process.env.THROTTLE_AUTH_SIGNIN_LIMIT = '1';
    process.env.THROTTLE_AUTH_SIGNIN_TTL = '1500';
    process.env.THROTTLE_AUTH_SIGNUP_BLOCKED_TTL = '2500';

    const { auth } = throttleConfig();

    expect(auth.signin).toEqual({ ...AUTH_CONSTANTS.throttles.signin, limit: 1, ttl: 1500 });
    expect(auth.signup).toEqual({ ...AUTH_CONSTANTS.throttles.signup, blockDuration: 2500 });
  });

  it('uses the default only for the variables that are absent', () => {
    process.env.THROTTLE_AUTH_SIGNUP_LIMIT = '3';

    const { auth } = throttleConfig();

    expect(auth.signup).toEqual({ ...AUTH_CONSTANTS.throttles.signup, limit: 3 });
    expect(auth.signin).toEqual(AUTH_CONSTANTS.throttles.signin);
  });
});
