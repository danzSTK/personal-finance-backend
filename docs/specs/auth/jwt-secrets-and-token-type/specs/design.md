---
area: auth
feature: jwt-secrets-and-token-type
type: spec-design
status: current
last_reviewed: 2026-12-17
issue: https://github.com/danzSTK/personal-finance-backend/issues/175
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/compatibility.md
---

# Design - Validação De Segredos No Boot E Claim `typ` Nos JWTs

## Arquitetura E Camadas Tocadas

- **Validação de configuração (`api/src/config/`):**
  - Extrair helper puro `getAuthSecretsConfigInvariantError(value: Record<string, unknown>): string | null` em `api/src/config/auth-secrets-env.schema.ts` (seguindo o padrão de `getWorkerConfigInvariantError` e `getEmailTemplateParamsEncryptionConfigInvariantError`).
  - Integrar no `.custom(...)` do schema Joi em `api/src/config/config.module.ts`.
- **Constante tipada de tipo de JWT (`api/src/modules/auth/domain/constants/jwt-token-type.constants.ts`):**
  - `export const JwtTokenType = { ACCESS: 'access', REFRESH: 'refresh' } as const;`
  - `export type JwtTokenType = (typeof JwtTokenType)[keyof typeof JwtTokenType];`
- **Payload & emissão:**
  - `api/src/modules/auth/presentation/dto/jwt-payload.dto.ts`: adicionar `typ?: JwtTokenType;` (opcional durante `DB-COMPAT-008`).
  - `api/src/modules/auth/application/use-cases/generate-token/generate-token.use-case.ts`: incluir `typ: JwtTokenType.ACCESS` / `typ: JwtTokenType.REFRESH` e passar `algorithm: 'HS256'` + `issuer` explicitamente em ambos os `jwtService.sign(...)`.
- **Verificadores de token:**
  - `api/src/modules/auth/infrastructure/strategies/jwt.strategy.ts`: adicionar `algorithms: ['HS256']` ao `super({...})` e validar `if (payload.typ !== undefined && payload.typ !== JwtTokenType.ACCESS)` rejeitando com falha tipada `INVALID_TOKEN_TYPE` (integrado à taxonomia da issue `#67`/`#68`).
  - `api/src/modules/auth/infrastructure/strategies/jwt-refresh.strategy.ts`: endurecer `jwtFromRequest` (`typeof token === 'string' && token.trim() !== ''`), manter `algorithms: ['HS256']` e validar `if (payload.typ !== undefined && payload.typ !== JwtTokenType.REFRESH)`.
  - `api/src/modules/auth/application/services/refresh-token-validation.service.ts`: `getSessionJti(rawRefreshToken: unknown): string` passa `algorithms: ['HS256']` explicitamente em `jwtService.verify(...)`, retorna `string` (`payload.jti`) e lança `InvalidRefreshTokenError` (`401`) se o token estiver ausente, inválido, expirado, sem `jti` ou com `payload.typ !== undefined && payload.typ !== JwtTokenType.REFRESH`.
  - `api/src/modules/auth/application/use-cases/logout/logout.use-case.ts`: passar `issuer` e `algorithms: ['HS256']` explicitamente em `jwtService.verify(...)` do refresh token e rejeitar com `InvalidRefreshTokenError` se `payload.typ !== undefined && payload.typ !== JwtTokenType.REFRESH`.

## Regras De Invariante De Segredos

```ts
const PRODUCTION_MIN_AUTH_SECRET_LENGTH = 43;
const FORBIDDEN_PRODUCTION_SECRET_PREFIXES = [
  'replace_with_',
  'example_',
  'container-smoke-',
  'ci-',
] as const;
const FORBIDDEN_PRODUCTION_SECRET_EXACT_VALUES = [
  'test-password-change-hmac-secret-32-characters',
] as const;
```

Ordem de checagem quando `PROCESS_ROLE === 'api'`:
1. Normalizar via `trim()` apenas para verificação (sem mutar o valor assinado se não necessário — ou validar `value.trim().length` para impedir espaços falsificando comprimento).
2. Sempre (todos os `NODE_ENV`): rejeitar se `JWT_ACCESS_SECRET.trim() === JWT_REFRESH_SECRET.trim()`.
3. Quando `NODE_ENV === 'production'`:
   - Para cada uma das 3 chaves (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET`):
     - Rejeitar se `secret.trim().length < 43`.
     - Rejeitar se `secret.trim().toLowerCase()` começar com qualquer prefixo em `FORBIDDEN_PRODUCTION_SECRET_PREFIXES` ou for igual a um valor em `FORBIDDEN_PRODUCTION_SECRET_EXACT_VALUES`.
   - Rejeitar se `PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET.trim()` for igual a `JWT_ACCESS_SECRET.trim()` ou `JWT_REFRESH_SECRET.trim()`.
4. Nunca incluir o conteúdo dos segredos na mensagem de erro.

## Compatibilidade N/N+1 (`DB-COMPAT-008`)

| Combinação | Compatível? | Motivo |
| --- | --- | --- |
| Code N validando token emitido por Code N+1 (com `typ`) | sim | Code N ignora claims extras no payload JWT |
| Code N+1 validando token emitido por Code N (sem `typ`) | sim | `payload.typ === undefined` é aceito durante a janela de transição |
| Token com `typ` trocado ou desconhecido em Code N+1 | rejeitado (`401`) | `payload.typ !== undefined && payload.typ !== expected` |

**Gate de remoção (R2):** após pelo menos `14` dias do deploy em produção (cobrindo com margem o TTL máximo de refresh tokens legados) e com Code N removido de `previous.env`, exigir `payload.typ === expected` (rejeitando também `payload.typ === undefined`).

## Estratégia De Testes

- Unitários em `api/src/config/auth-secrets-config-invariants.spec.ts` (mesmo padrão de `worker-config-invariants.spec.ts`).
- Unitários em `generate-token.use-case.spec.ts`, `jwt.strategy.spec.ts`, `jwt-refresh.strategy.spec.ts`, `refresh-token-validation.service.spec.ts` e `logout.use-case.spec.ts`.
- Integração/E2E: verificar que `api/test/process-config.integration-spec.ts` e `api/test/refresh-token-rotation.integration-spec.ts` continuam passando, incluindo tokens legados sem `typ` e rejeição de `typ` trocado.

## Impacto Documental

- `docs/architecture/compatibility.md`: registrar `DB-COMPAT-008`.
- `docs/configuration.md`: documentar mínimo de 43 chars em produção, proibição de placeholders e distinção obrigatória dos 3 segredos.
- `docs/deploy.md`: esclarecer que `.env.exemple` não é fonte de segredos válidos para produção e orientar geração via `openssl rand -base64 48`.
- `docs/security/README.md`: registrar claim `typ`, `HS256` fixo e validação de segredos no boot.
