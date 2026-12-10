import Joi from 'joi';
import { bullmqRedisPasswordSchema } from './bullmq-env.schema';

describe('bullmqRedisPasswordSchema', () => {
  const schema = Joi.object({
    NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
    BULLMQ_REDIS_PASSWORD: bullmqRedisPasswordSchema,
  });

  describe('NODE_ENV=production', () => {
    it('rejects a missing BULLMQ_REDIS_PASSWORD', () => {
      const { error } = schema.validate({ NODE_ENV: 'production' });

      expect(error?.message).toContain('"BULLMQ_REDIS_PASSWORD" is required');
    });

    it('rejects an empty BULLMQ_REDIS_PASSWORD', () => {
      const { error } = schema.validate({ NODE_ENV: 'production', BULLMQ_REDIS_PASSWORD: '' });

      expect(error?.message).toContain('"BULLMQ_REDIS_PASSWORD" is not allowed to be empty');
    });

    it('accepts a non-empty BULLMQ_REDIS_PASSWORD', () => {
      const { error } = schema.validate({ NODE_ENV: 'production', BULLMQ_REDIS_PASSWORD: 'queue-secret' });

      expect(error).toBeUndefined();
    });
  });

  describe.each(['development', 'test'])('NODE_ENV=%s', nodeEnv => {
    it('keeps BULLMQ_REDIS_PASSWORD optional and allows an empty value', () => {
      expect(schema.validate({ NODE_ENV: nodeEnv }).error).toBeUndefined();
      expect(schema.validate({ NODE_ENV: nodeEnv, BULLMQ_REDIS_PASSWORD: '' }).error).toBeUndefined();
    });
  });
});
