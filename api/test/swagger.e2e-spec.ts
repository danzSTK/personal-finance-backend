import { ApiController } from '@/app/api/api.controller';
import { configureSwagger } from '@/app/api/swagger.setup';
import { INestApplication } from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

interface OpenApiDocumentResponse {
  openapi: string;
  info: {
    title: string;
    version: string;
  };
  paths: Record<string, unknown>;
}

describe('Swagger conditional mounting (e2e)', () => {
  let app: INestApplication | undefined;

  const createApp = async (swaggerEnabled: boolean): Promise<INestApplication> => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [ApiController],
    }).compile();

    const instance = moduleFixture.createNestApplication();
    configureSwagger(instance, swaggerEnabled);
    await instance.init();
    return instance;
  };

  afterEach(async () => {
    jest.restoreAllMocks();
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  describe('when disabled (configureSwagger(app, false))', () => {
    it('does not invoke SwaggerModule.createDocument or SwaggerModule.setup and returns 404 on docs routes', async () => {
      const createDocumentSpy = jest.spyOn(SwaggerModule, 'createDocument');
      const setupSpy = jest.spyOn(SwaggerModule, 'setup');

      app = await createApp(false);
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      expect(createDocumentSpy).not.toHaveBeenCalled();
      expect(setupSpy).not.toHaveBeenCalled();

      await request(httpServer).get('/').expect(200).expect('Personal Finance App API is running!');
      await request(httpServer).get('/docs').expect(404);
      await request(httpServer).get('/docs/').expect(404);
      await request(httpServer).get('/docs-json').expect(404);
      await request(httpServer).get('/docs-yaml').expect(404);
    });
  });

  describe('when enabled (configureSwagger(app, true))', () => {
    it('serves OpenAPI JSON, YAML and Swagger UI HTML on /docs routes', async () => {
      app = await createApp(true);
      const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

      const jsonResponse = await request(httpServer).get('/docs-json').expect(200);
      const document = jsonResponse.body as OpenApiDocumentResponse;

      expect(typeof document.openapi).toBe('string');
      expect(document.info.title).toBe('Finance App API');
      expect(document.info.version).toBe('1.0');
      expect(document.paths).toHaveProperty('/');

      const uiResponse = await request(httpServer).get('/docs').redirects(1).expect(200);

      expect(uiResponse.headers['content-type']).toMatch(/text\/html/i);
      expect(uiResponse.text).toContain('Swagger UI');

      const yamlResponse = await request(httpServer).get('/docs-yaml').expect(200);

      expect(yamlResponse.text).toContain('openapi:');
      expect(yamlResponse.text).toContain('Finance App API');
    });
  });
});
