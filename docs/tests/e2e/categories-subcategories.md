# `categories-subcategories.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/categories-subcategories.e2e-spec.ts`
- Categoria: E2E
- Objetivo: validar o contrato HTTP da hierarquia de categorias e subcategorias em 2 níveis (`POST /categories`, `GET /categories`, `GET /categories/:id`, `PATCH /categories/:id`, `PATCH /categories/:id/archive`, `PATCH /categories/:id/unarchive`, `DELETE /categories/:id`, `POST /categories/:id/delete-with-merge`) e o filtro hierárquico `includeSubcategories` em `GET /transactions`.
- Fora de escopo: validação criptográfica de JWT/cookies, guard de verificação de e-mail, persistência real em PostgreSQL (triggers, constraints e locks `FOR UPDATE`), cache real em Redis (`categories:v2:*`) e execução real dos use cases.

## Comportamentos comprovados

- rejeita requisições sem sessão autenticada em `GET /categories`, `POST /categories` e `GET /transactions` com `401 UNAUTHORIZED` antes de invocar os use cases;
- `POST /categories`:
  - cria categoria raiz com `type` obrigatório retornando `201`, `object: "category.item"` e `parentId: null`;
  - rejeita categoria raiz sem `type` com `400 VALIDATION_ERROR`;
  - aceita subcategoria com `parentId` e sem `type`, encaminha `type: undefined` ao use case e retorna `parentId`, `colorToken: null` e `iconKey: null` (valores crus);
  - aceita subcategoria com `parentId` e `type` explícito retornando `201`;
  - rejeita `parentId` não-UUID com `400 VALIDATION_ERROR`;
  - mapeia via `AppExceptionFilter` os erros `CategoryParentNotFoundError` (`404 CATEGORY_PARENT_NOT_FOUND`), `CategoryParentArchivedError` (`409 CATEGORY_PARENT_ARCHIVED`), `CategoryParentTypeMismatchError` (`409 CATEGORY_PARENT_TYPE_MISMATCH`), `CategoryHierarchyDepthExceededError` (`409 CATEGORY_HIERARCHY_DEPTH_EXCEEDED`) e `CategoryNameAlreadyExistsError` (`409 CATEGORY_NAME_ALREADY_EXISTS`);
- `GET /categories` retorna `object: "category.list"` com `data[]` em árvore (`object: "category.tree_item"`, `parentId: null` nas raízes e `children[]` com `object: "category.item"` e `parentId` apontando para o pai), `meta` de paginação e encaminha `includeArchived`, `type`, `search`, `page` e `limit` com tipos convertidos;
- `GET /categories/:id` retorna `CategoryTreeItemResponseDto` (`object: "category.tree_item"`, `parentId: null` e `children[]`) para categoria raiz, retorna `CategoryResponseDto` (`object: "category.item"`, `parentId` preenchido e omitindo a chave `children`) para subcategoria, encaminha `includeArchived=true`/`false` como booleano e rejeita `includeArchived=invalid` com `400 VALIDATION_ERROR`;
- `PATCH /categories/:id` aceita `parentId: "<uuid>"` (mover/rebaixar) e `parentId: null` (promover para raiz), rejeita `parentId` não-UUID com `400 VALIDATION_ERROR` e mapeia `InvalidCategoryError` (`400 INVALID_CATEGORY`), `CategoryHierarchyDepthExceededError` (`409 CATEGORY_HIERARCHY_DEPTH_EXCEEDED`) e `CategoryParentNotFoundError` (`404 CATEGORY_PARENT_NOT_FOUND`);
- `PATCH /categories/:id/archive` retorna `204` no sucesso e mapeia `CategoryHasActiveSubcategoriesError` para `409 CATEGORY_HAS_ACTIVE_SUBCATEGORIES`;
- `PATCH /categories/:id/unarchive` retorna `204` no sucesso e mapeia `CategoryParentArchivedError` para `409 CATEGORY_PARENT_ARCHIVED`;
- `DELETE /categories/:id` e `POST /categories/:id/delete-with-merge` retornam `204` no sucesso e mapeiam `CategoryHasSubcategoriesError` para `409 CATEGORY_HAS_SUBCATEGORIES`;
- `GET /transactions` aceita `categoryId` sem `includeSubcategories` (encaminha `undefined`), `categoryId` com `includeSubcategories=true`/`false` (encaminha booleano real), `includeSubcategories=false` sem `categoryId` e rejeita `includeSubcategories=invalid` com `400 VALIDATION_ERROR`.

## Composição

- Componentes reais: aplicação NestJS, `CategoriesController`, `TransactionsController`, DTOs de entrada e resposta de `categories` e `transactions`, `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `transform`, `enableImplicitConversion`, `createValidationException`), `AppExceptionFilter`, roteamento HTTP e Supertest.
- Componentes mockados: todos os use cases injetados em `CategoriesController` e `TransactionsController`, além de `TestSessionGuard` (guard sintético registrado como `APP_GUARD` que valida bearer token de teste e injeta um `User` sintético).

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| Nenhuma externa | — | processo Jest/Nest em memória | — |

- Docker: não.
- Rede externa: não.
- Credenciais reais: não.
- Portas: porta efêmera em memória gerenciada pelo Supertest.

## Isolamento e cleanup

Usa entidades sintéticas (`User`, `Category` raiz, `Category` subcategoria e `Transaction`) recriadas com mocks limpos em `beforeEach` (`jest.clearAllMocks()`). Não depende de ordem de execução nem de variáveis de ambiente locais, e encerra a aplicação NestJS em `afterAll` (`app.close()`).

## Execução

```bash
# Diagnóstico direcionado
npm run test:e2e -- categories-subcategories.e2e-spec.ts

# Validação agregada obrigatória
npm run test:e2e
```

- Job de CI: `Unit and E2E tests`.
- Falhas de ambiente conhecidas: nenhuma específica além de build/dependências Node padrão.

## Quando atualizar

Atualizar esta página quando mudarem rotas de `categories` ou `transactions`, DTOs de criação/edição/consulta/resposta, mapeamentos de `PlatformErrors` no `AppExceptionFilter`, comportamentos de validação (`ValidationPipe`) ou mocks do módulo de teste.
