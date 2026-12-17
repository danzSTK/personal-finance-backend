import Joi from 'joi';
import { throttleEnvSchema } from './throttle-env.schema';

const AUTH_KEYS = [
  'THROTTLE_AUTH_SIGNIN_TTL',
  'THROTTLE_AUTH_SIGNIN_LIMIT',
  'THROTTLE_AUTH_SIGNIN_BLOCKED_TTL',
  'THROTTLE_AUTH_SIGNUP_TTL',
  'THROTTLE_AUTH_SIGNUP_LIMIT',
  'THROTTLE_AUTH_SIGNUP_BLOCKED_TTL',
] as const;

describe('throttleEnvSchema', () => {
  const schema = Joi.object(throttleEnvSchema);

  it('accepts an environment without THROTTLE_AUTH_* and does not inject defaults for them', () => {
    const { error, value } = schema.validate({}) as { error?: Joi.ValidationError; value: Record<string, unknown> };

    expect(error).toBeUndefined();
    AUTH_KEYS.forEach(key => expect(value).not.toHaveProperty(key));
    expect(value).toMatchObject({ THROTTLE_DEFAULT_TTL: 60000, THROTTLE_DEFAULT_LIMIT: 20 });
  });

  describe.each(AUTH_KEYS)('%s', key => {
    it.each(['0', '-1', '1.5', 'abc', ''])('rejects %p', invalid => {
      const { error } = schema.validate({ [key]: invalid });

      expect(error).toBeDefined();
      expect(error?.message).toContain(key);
    });

    it('accepts a positive integer string and converts it to a number', () => {
      const { error, value } = schema.validate({ [key]: '5' }) as {
        error?: Joi.ValidationError;
        value: Record<string, unknown>;
      };

      expect(error).toBeUndefined();
      expect(value[key]).toBe(5);
    });
  });
});
