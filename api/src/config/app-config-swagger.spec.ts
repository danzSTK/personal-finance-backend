import { AppStatus } from '@/common/models/enums';
import appConfig from '@/config/app.config';
import { swaggerEnabledEnvSchema } from '@/config/config.module';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import Joi from 'joi';

interface ValidatedSwaggerEnv {
  SWAGGER_ENABLED?: boolean;
}

interface ValidationOutput {
  error?: Joi.ValidationError;
  value: ValidatedSwaggerEnv;
}

describe('appConfig swaggerEnabled and SWAGGER_ENABLED validation', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.NODE_ENV;
    delete process.env.SWAGGER_ENABLED;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('appConfig.swaggerEnabled defaults by NODE_ENV', () => {
    it('defaults to true when NODE_ENV and SWAGGER_ENABLED are omitted', () => {
      expect(appConfig().swaggerEnabled).toBe(true);
    });

    it('defaults to true in development when SWAGGER_ENABLED is omitted', () => {
      process.env.NODE_ENV = AppStatus.DEVELOPMENT;

      expect(appConfig().swaggerEnabled).toBe(true);
    });

    it('defaults to false in production when SWAGGER_ENABLED is omitted', () => {
      process.env.NODE_ENV = AppStatus.PRODUCTION;

      expect(appConfig().swaggerEnabled).toBe(false);
    });

    it('defaults to false in test when SWAGGER_ENABLED is omitted', () => {
      process.env.NODE_ENV = AppStatus.TEST;

      expect(appConfig().swaggerEnabled).toBe(false);
    });

    it('falls back to NODE_ENV default when SWAGGER_ENABLED is an empty string', () => {
      process.env.NODE_ENV = AppStatus.PRODUCTION;
      process.env.SWAGGER_ENABLED = '';
      expect(appConfig().swaggerEnabled).toBe(false);

      process.env.NODE_ENV = AppStatus.DEVELOPMENT;
      process.env.SWAGGER_ENABLED = '';
      expect(appConfig().swaggerEnabled).toBe(true);
    });
  });

  describe('appConfig.swaggerEnabled explicit overrides', () => {
    it.each([
      [AppStatus.PRODUCTION, 'true', true],
      [AppStatus.PRODUCTION, 'TRUE', true],
      [AppStatus.PRODUCTION, 'false', false],
      [AppStatus.DEVELOPMENT, 'false', false],
      [AppStatus.DEVELOPMENT, 'FALSE', false],
      [AppStatus.DEVELOPMENT, 'true', true],
      [AppStatus.TEST, 'true', true],
      [AppStatus.TEST, 'false', false],
    ])('resolves NODE_ENV=%s with SWAGGER_ENABLED=%s to %s', (nodeEnv, swaggerEnabled, expected) => {
      process.env.NODE_ENV = nodeEnv;
      process.env.SWAGGER_ENABLED = swaggerEnabled;

      expect(appConfig().swaggerEnabled).toBe(expected);
    });
  });

  describe('SWAGGER_ENABLED Joi schema validation', () => {
    const schema = Joi.object({
      SWAGGER_ENABLED: swaggerEnabledEnvSchema,
    });

    const validate = (env: Record<string, unknown>): ValidationOutput =>
      schema.validate(env) as unknown as ValidationOutput;

    it('accepts an environment without SWAGGER_ENABLED and does not inject a default', () => {
      const result = validate({});

      expect(result.error).toBeUndefined();
      expect(result.value).not.toHaveProperty('SWAGGER_ENABLED');
    });

    it.each([
      ['true', true],
      ['TRUE', true],
      ['false', false],
      ['FALSE', false],
    ])('converts %p to boolean %p', (input, expected) => {
      const result = validate({ SWAGGER_ENABLED: input });

      expect(result.error).toBeUndefined();
      expect(result.value.SWAGGER_ENABLED).toBe(expected);
    });

    it.each(['invalid', '', '1', '0', 'yes', 'no'])('rejects %p so bootstrap fails', input => {
      const result = validate({ SWAGGER_ENABLED: input });

      expect(result.error).toBeDefined();
      expect(result.error?.message).toContain('SWAGGER_ENABLED');
    });

    it('fails NestConfigModule bootstrap when SWAGGER_ENABLED is invalid', async () => {
      process.env.SWAGGER_ENABLED = 'invalid';

      await expect(
        Test.createTestingModule({
          imports: [
            NestConfigModule.forRoot({
              ignoreEnvFile: true,
              load: [appConfig],
              validationSchema: schema,
            }),
          ],
        }).compile(),
      ).rejects.toThrow(/SWAGGER_ENABLED/);
    });
  });
});
