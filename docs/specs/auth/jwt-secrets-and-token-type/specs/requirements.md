---
area: auth
feature: jwt-secrets-and-token-type
type: spec-requirements
status: current
last_reviewed: 2026-12-17
issue: https://github.com/danzSTK/personal-finance-backend/issues/175
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../configuration.md
  - ../../../../deploy.md
  - ../../../../security/README.md
  - ../../../../architecture/compatibility.md
---

# Requirements - Validação De Segredos No Boot E Claim `typ` Nos JWTs

## Estado De Aprovação

Aprovada pelo responsável pelo produto em 2026-12-17. Cobre a issue `#175`.

## Contexto

- Atualmente, `api/src/config/config.module.ts` valida `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` e `PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET` apenas com `min(32)`: não impede valores placeholder do `.env.exemple` ou fixtures em produção nem impede que os segredos sejam idênticos entre si.
- Os payloads de access token e refresh token não carregam claim explícita de tipo (`typ`), fazendo a separação depender unicamente de segredos distintos em configuração.
- `JwtStrategy` não fixa explicitamente `algorithms: ['HS256']` nas opções do Passport (ao contrário de `JwtRefreshStrategy`).

## Escopo

- Validar invariantes dos três segredos de autenticação da API no boot (`config.module.ts`), mantendo o worker sem exigir segredos da API.
- Emitir claim `typ` (`'access'` ou `'refresh'`, via constante tipada) nos tokens e validá-la em todos os verificadores (`JwtStrategy`, `JwtRefreshStrategy`, `RefreshTokenValidationService` e `LogoutUseCase`).
- Fixar explicitamente `algorithms: ['HS256']` em `JwtStrategy` e na assinatura/verificação de access e refresh tokens.
- Tolerar temporariamente tokens sem `typ` emitidos antes do deploy (`DB-COMPAT-008`) com gate objetivo de remoção.
- Atualizar testes de configuração, strategies e documentação (`docs/configuration.md`, `docs/deploy.md`, `docs/security/README.md`, `docs/architecture/compatibility.md`).

## Fora De Escopo

- Rotação automática de segredos em produção ou alteração de valores reais do servidor.
- Alteração de tempo de vida (`JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN`).

## Requisitos

- **R1.** `WHEN` `PROCESS_ROLE=api` e `NODE_ENV=production`, `THE SYSTEM SHALL` falhar no boot se qualquer um dos segredos `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` ou `PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET`:
  - tiver menos de `43` caracteres (após `trim`);
  - iniciar com prefixos conhecidos de placeholder (case-insensitive): `replace_with_`, `example_`, `container-smoke-`, `ci-` ou for igual ao default de teste `test-password-change-hmac-secret-32-characters`;
  - for igual a qualquer outro dos três segredos (distinção dois a dois).
- **R2.** `WHEN` `PROCESS_ROLE=api` e `NODE_ENV` for `development` ou `test`, `THE SYSTEM SHALL` manter o mínimo de `32` caracteres e falhar no boot se `JWT_ACCESS_SECRET` for igual a `JWT_REFRESH_SECRET`.
- **R3.** `WHEN` qualquer invariante de segredo falhar no boot, `THE SYSTEM SHALL` emitir mensagem clara indicando apenas os nomes das variáveis afetadas, nunca ecoando os valores dos segredos.
- **R4.** `WHEN` `PROCESS_ROLE=worker`, `THE SYSTEM SHALL` continuar iniciando sem exigir `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` ou `PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET`.
- **R5.** `WHEN` `GenerateTokenUseCase` emitir tokens, `THE SYSTEM SHALL` incluir `typ: JwtTokenType.ACCESS` (`'access'`) no payload do access token e `typ: JwtTokenType.REFRESH` (`'refresh'`) no payload do refresh token, assinando ambos explicitamente com `algorithm: 'HS256'` e `issuer`.
- **R6.** `WHEN` um refresh token (`typ: 'refresh'`) for apresentado no cookie de access token, `THE SYSTEM SHALL` rejeitar a requisição com `401`, mesmo que os segredos de assinatura fossem idênticos.
- **R7.** `WHEN` um access token (`typ: 'access'`) for apresentado no cookie de refresh token (em `POST /auth/refresh`, `GET /auth/sessions` ou `POST /auth/logout`), `THE SYSTEM SHALL` rejeitar o token como inválido com `401` (`InvalidRefreshTokenError` em `RefreshTokenValidationService.getSessionJti` e `LogoutUseCase`, e rejeição na `JwtRefreshStrategy`), mesmo que os segredos fossem idênticos.
- **R8.** `WHEN` `JwtStrategy` verificar um access token, `THE SYSTEM SHALL` restringir explicitamente `algorithms: ['HS256']`.
- **R9.** `WHEN` um token emitido antes do deploy (sem claim `typ`) for apresentado durante a janela de compatibilidade `DB-COMPAT-008`, `THE SYSTEM SHALL` continuar aceitando-o para evitar logout em massa durante deploy ou rollback.

## Casos Limite

- **Segredo com espaços apenas ou padding de espaços:** validar comprimento e comparação com `trim()`, rejeitando espaços-em-branco que simulam comprimento mínimo.
- **`typ` presente com valor desconhecido** (ex.: `'id'`, `''`, número): rejeitado em ambos os fluxos (tolerância cobre exclusivamente `payload.typ === undefined`).
- **Fixtures de teste (`container-smoke.env`):** usa `NODE_ENV=test` e segredos distintos entre si, portanto continua passando no smoke test, mas falha se usado com `NODE_ENV=production`.
- **Pré-requisito de produção:** antes de promover para produção, validar em `/opt/danfy/secrets/backend.env` que os 3 segredos têm ≥ 43 chars, não usam prefixo placeholder e são distintos entre si.

## Critérios De Aceite

- Teste unitário dedicado de invariantes de segredos (`api/src/config/auth-secrets-config-invariants.spec.ts`) cobrindo `production`, `development`, `test` e `worker`, placeholders, comprimento mínimo (`43` vs `32`), igualdade entre os 3 segredos e ausência de vazamento dos valores nas mensagens.
- Testes de `JwtStrategy`, `JwtRefreshStrategy`, `RefreshTokenValidationService`, `LogoutUseCase` e `GenerateTokenUseCase` provando emissão de `typ`, rejeição de `typ` trocado/inválido nos dois sentidos e aceitação transitória de tokens sem `typ`.
- `docs/configuration.md`, `docs/deploy.md`, `docs/security/README.md` e `docs/architecture/compatibility.md` (`DB-COMPAT-008`) atualizados.
