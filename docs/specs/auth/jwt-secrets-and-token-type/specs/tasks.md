---
area: auth
feature: jwt-secrets-and-token-type
type: spec-tasks
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/175
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Validação De Segredos No Boot E Claim `typ` Nos JWTs

- [ ] 1. Implementar validação de invariantes dos 3 segredos de autenticação (`getAuthSecretsConfigInvariantError`) e integrá-la ao schema Joi de `api/src/config/config.module.ts`.
- [ ] 2. Criar `JwtTokenType` em `api/src/modules/auth/domain/constants/jwt-token-type.constants.ts` e adicionar `typ?: JwtTokenType` em `JwtPayloadDto`.
- [ ] 3. Atualizar `GenerateTokenUseCase` para emitir `typ` (`access`/`refresh`), `algorithm: 'HS256'` e `issuer` explícito em ambos os tokens.
- [ ] 4. Atualizar `JwtStrategy` (`algorithms: ['HS256']` + validação de `typ`), `JwtRefreshStrategy` (hardening do extractor + validação de `typ`), `RefreshTokenValidationService` e `LogoutUseCase` mantendo tolerância transitória para `typ === undefined`.
- [ ] 5. Adicionar testes unitários (`auth-secrets-config-invariants.spec.ts`, strategies, `GenerateTokenUseCase`, `RefreshTokenValidationService`, `LogoutUseCase`) e validar suítes de integração/E2E existentes.
- [ ] 6. Atualizar `docs/architecture/compatibility.md` (`DB-COMPAT-008`), `docs/configuration.md`, `docs/deploy.md` e `docs/security/README.md`.
