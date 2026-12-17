import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function configureSwagger(app: INestApplication, enabled: boolean): void {
  if (!enabled) {
    return;
  }

  const config = new DocumentBuilder()
    .setTitle('Finance App API')
    .setDescription('API de controle financeiro')
    .setVersion('1.0')
    .addTag('auth', 'Autenticação e Sessões')
    .addTag('users', 'Perfil e dados do usuário autenticado')
    .addTag('health', 'Health checks da aplicação')
    .addTag('app', 'Informações públicas da API')
    .addBearerAuth()
    .addCookieAuth(
      'accessToken',
      {
        type: 'apiKey',
        in: 'cookie',
      },
      'accessToken',
    )
    .addCookieAuth(
      'refreshToken',
      {
        type: 'apiKey',
        in: 'cookie',
      },
      'refreshToken',
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);

  SwaggerModule.setup('docs', app, document);
}
