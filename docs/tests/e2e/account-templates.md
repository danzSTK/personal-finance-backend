# `account-templates.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/account-templates.e2e-spec.ts`
- Categoria: E2E HTTP isolado.
- Objetivo: validar catálogo, proteção de sessão e o contrato HTTP discriminado de account templates em `POST /accounts` e `PATCH /accounts/:id`.
- Fora de escopo: validação criptográfica do JWT, PostgreSQL, Redis e Object Storage real.

## Comportamentos comprovados

- rejeita requests sem sessão autenticada com `401 UNAUTHORIZED` antes de invocar o use case;
- catálogo `GET /account-templates` não expõe `ownerUserId` nem `logoStorageKey`;
- `POST /accounts` aceita `template.type=institutional` com `templateId` aninhado e responde com `templateId` (não nulo) e `template.colorToken`, sem os campos legados `color` e `icon`;
- `PATCH /accounts/:id` aceita `template.type=custom` parcial e responde com `templateId` (não nulo), sem `color` e `icon`;
- `templateId` na raiz do payload é rejeitado com `400 VALIDATION_ERROR`;
- campos legados aposentados `color` e `icon` em `POST /accounts` e `PATCH /accounts/:id` são rejeitados com `400 VALIDATION_ERROR` (`forbidNonWhitelisted`).

## Composição

- Componentes reais: aplicação NestJS, `AccountTemplatesController`, `AccountsController`, `ValidationPipe` global (`whitelist` + `forbidNonWhitelisted`), `AppExceptionFilter`, roteamento HTTP e Supertest.
- Componentes mockados: use cases de `accounts`, `AccountTemplateResponseAssembler` e `TestSessionGuard` (guard sintético que reproduz `401`; a integração real de JWT continua coberta pelas suítes de auth).

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| Nenhuma externa | — | processo Jest/Nest em memória | — |

- Docker: não.
- Rede externa: não.
- Credenciais reais: não.
- Portas: porta efêmera em memória gerenciada pelo Supertest.

## Isolamento e cleanup

Usa entidades sintéticas de `Account` e `AccountTemplate` recriadas em `beforeEach` com `jest.clearAllMocks()`. A aplicação NestJS é encerrada em `afterAll`.

## Execução

```bash
# Diagnóstico direcionado
npm run test:e2e -- account-templates.e2e-spec.ts

# Validação agregada obrigatória
npm run test:e2e
```

- Job de CI: `Unit and E2E tests`.
- Falhas de ambiente conhecidas: nenhuma específica além de build/dependências Node padrão.

## Quando atualizar

Atualizar esta página quando mudarem rota, autenticação, discriminador `template`, campos públicos, validação estrita (`forbidNonWhitelisted`) ou política de exposição de owner/storage.
