---
area: auth
feature: auth-error-contract-v2
type: spec-tasks
status: current
last_reviewed: 2026-12-10
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tarefas — adaptação ao contrato de erros de auth v2

## Erros compartilhados (`src/shared/errors`)

- [x] 1. Adicionar `UNSUPPORTED_MEDIA_TYPE` e `BAD_REQUEST` e mover `PAYLOAD_TOO_LARGE` para o bloco global em `src/shared/errors/apiErrorCodes.ts`
- [x] 2. Mapear `PAYLOAD_TOO_LARGE` (copy genérica "Conteúdo grande demais", bloco global, recuperação `correct-fields`), `UNSUPPORTED_MEDIA_TYPE` e `BAD_REQUEST` (mesma copy) em `resolveApiError.ts`, preservando `AVATAR_FILE_TOO_LARGE` e o contexto de avatar
- [x] 3. Mapear `POTENTIAL_SESSION_HIJACKING` ("Sua sessão foi encerrada por segurança") em `resolveApiError.ts` para superfícies que ainda exibam o erro
- [x] 3a. `VALIDATION_ERROR` sem `details.fields` em contextos de leitura resolve para a copy de falha de carregamento do contexto (formulários inalterados)
- [x] 4. Testes de `resolveApiError` para `413`, `415`, `BAD_REQUEST`, hijacking, avatar e `VALIDATION_ERROR` sem campos (leitura vs. formulário)

## Limites de URL e formulário

- [x] 5. Criar `API_MAX_PAGE = 10000` em `src/shared/config/pagination.ts` e ignorar `page` maior nos parsers de URL de transactions e fiscal-notes (patch com `page` acima do limite mantém a página atual), com testes; categories não usa `page` na URL
- [x] 6. Limitar `sortOrder <= 2147483647` em `categoryFormSchema` ("Use um número de até 2.147.483.647."), com teste de schema

## Sign-in notice e callback Google

- [x] 7. Constantes e tipos dos avisos (`session-ended-security`, `google-account-link-required`, `google-email-not-verified`, `google-oauth-failed`, `google-sign-in-failed`) e catálogo de copy em `src/features/auth/constants/`
- [x] 8. Criar `useSignInNoticeStore` (Zustand persistido em `sessionStorage`) com `setNotice` e `consumeNotice` (devolve e limpa o aviso), com testes
- [x] 9. Reescrever `AuthCallbackPage` para mapear `?error=` → aviso → `/sign-in`, sem `/users/me` e sem o toast genérico, com copy genérica para código desconhecido; testes
- [x] 10. Exibir o aviso inline em `SignInForm` via `SignInNoticeAlert` (molecule, `ui/alert`, dispensável), consumindo-o do store (`consumeNotice`); testes
- [x] 11. Adicionar `google_oauth_failed` a `GOOGLE_LINK_ERROR_MESSAGES` e a `LinkProviderCallbackParams`; teste de `LinkProviderCallbackPage`

## Sessão encerrada por segurança

- [x] 12. Estender `AuthTabMessage`/`parseAuthTabMessage` com `reason?: 'security'` em `session-ended`
- [x] 13. `useAuthStore.logout(reason?)`: `logout('security')` grava o aviso, e o `session-ended` publicado carrega `reason: 'security'`; o receptor (apenas aba autenticada) grava o aviso, chama `useAuthStore.persist.clearStorage()` e redireciona, sem `clearAuth()` (`DEC-009`); testes
- [x] 14. Em `auth.api.ts`, tratar `401 POTENTIAL_SESSION_HIJACKING` do refresh com `logout('security')` e `INVALID_REFRESH_TOKEN`/demais `401` com `logout()`; testes

## Conta pendente e sign-in

- [x] 15. `SecuritySettings`: ocultar vincular Google, vincular e-mail/senha e alterar senha para `PENDING_EMAIL_VERIFICATION`, mostrar a orientação com ação "Verificar e-mail" e não consultar `GET /auth/password/change/status`; testes
- [x] 16. `SignInForm`: aplicar `400 VALIDATION_ERROR` com `applyApiFieldErrors`, mantendo o payload `{ email, password }`; testes

## Documentação e verificação

- [x] 17. Criar esta spec e atualizar a documentação viva (`docs/auth/`, `docs/architecture/api-error-handling.md`, docs de transactions/fiscal-notes (`page`) e categories (`sortOrder`), `src/features/auth/AGENTS.md`) com a nova decisão `DEC-AUTH-015`
- [x] 18. Executar `npm run lint`, os testes dos arquivos afetados e `npm run build` (mudança cruza `shared/errors`, módulos de lista e rotas)
- [x] 19. Validar com o backend local da branch de correções (ver "Validação sugerida" em [requirements.md](./requirements.md))
- [x] 20. Receptor de `session-ended` em `auth.store.ts`: `persist.clearStorage()` + `window.location.href` em vez de `clearAuth()`, para o aviso não ser consumido pela página que está saindo (`DEC-009`); docs de `DEC-AUTH-014`/`DEC-AUTH-015`, `session-and-cookie-model`, `session-lifecycle` e design da spec `cross-tab-session-refresh` atualizados
- [x] 21. `LinkProviderCallbackPage` retorna a `AUTH_ROUTES.settingsSecurity` em sucesso, erro e sem parâmetros (`DEC-010`); docs de `link-providers`, componentes e rotas atualizados
- [x] 22. `vite.config.ts`: entradas `/auth` e `/users` do proxy com `htmlBypass`, para `/auth/callback` e `/auth/link` não serem proxiadas ao backend em desenvolvimento (`DEC-011`); nota em `docs/auth/flows/oauth-google.md`
- [x] 23. Validação em navegador real (ver "Validação em navegador real" abaixo)

## Validação de nomes (#180) e botões Google (#170)

- [x] 24. Criar o schema Zod compartilhado de `firstName` em `src/features/auth/utils/validation.ts` (`trim`, 2–50, regex espelhada do backend com flags `iu`, mensagem "Use apenas letras, espaços, hífen ou apóstrofo, até 50 caracteres") e usá-lo em `signUpSchema` e `updateProfileSchema`, mantendo `lastName` em 2–255 (`DEC-012`)
- [x] 25. `signUpSchema.userName`: 3–50 caracteres e `/^[a-zA-Z0-9_-]+$/`; `updateUsernameSchema` inalterado
- [x] 26. Testes de schema: `firstName` válidos (`Ana`, `Jean-Luc`, `O'Neil`, `O’Neil`, `José Maria`, valor com espaços nas pontas aparado) e inválidos (1 e 51 caracteres, dois espaços, separador nas pontas, dígitos, `www`/`http`/`https` em qualquer caixa); `userName` 2/3/50/51 e `-`/`_`/`.`/espaço; `lastName` inalterado
- [x] 27. `AccountProfileForm`: conta com `firstName` antigo inválido mostra o erro de campo ao salvar e não envia `PATCH /users/me` (sem mudança no componente: `zodResolver(updateProfileSchema)` já valida o formulário inteiro no submit e exibe `errors.firstName`; regra coberta pelos testes de schema)
- [x] 28. `SocialButton` ("Continuar com Google") e botão "Vincular Google" de `SecuritySettings`: desabilitar após o clique e reabilitar em `pageshow` com `persisted === true` (`DEC-013`); testes
- [x] 29. Documentação viva e spec: `docs/auth/flows/{sign-up,manage-profile,oauth-google,link-providers}.md`, `docs/auth/components/{sign-up-form,profile-editor,sign-in-form,security-provider-controls}.md`, `docs/auth/reference/api-and-routes.md`, `docs/auth/decisions/profile-and-google-start-guards.md` (`DEC-AUTH-016`), `docs/auth/README.md` e `src/features/auth/AGENTS.md` sincronizados com esta entrega
- [x] 30. Executar `npm run lint`, testes e build
- [x] 31. Validar no backend local com #180 e #170 (ver "Validação sugerida" em [requirements.md](./requirements.md)) — validado pelo responsável com login Google real

## Notas de rollout

- Publicar antes ou junto do deploy do backend das issues #90, #171, #174, #186 e #187; a ordem final de deploy é decisão do responsável pelo release.
- Publicar junto com a coordenação de refresh entre abas (issue danzSTK/personal-finance-frontend#18, [`cross-tab-session-refresh`](../../cross-tab-session-refresh/specs/tasks.md)).
- A validação de `firstName`/`userName` (#180) e o `state` ligado ao navegador (#170) são mudanças de backend independentes das anteriores; o frontend pode ser publicado antes (o `400` já era tratado por `applyApiFieldErrors`) e o botão Google desabilitado é inofensivo sem o #170.

## Validação em navegador real

Executada em navegador real com o backend da branch de correções:

| Cenário | Resultado |
| --- | --- |
| `/auth/callback?error=account_link_required`, `google_email_not_verified`, `google_oauth_failed` e um código desconhecido | Cada um mostra o aviso inline correto em `/sign-in`, e o aviso **não** volta após recarregar a página |
| `/auth/link?error=google_oauth_failed` | Toast com "Não foi possível concluir o vínculo com o Google. Tente novamente." |
| Conta `PENDING_EMAIL_VERIFICATION` | Não alcança `/settings/security` (o guard redireciona para `/email-verification-pending`); o backend responde `403 EMAIL_VERIFICATION_REQUIRED` em JSON a `GET /auth/providers/link/google`, o que confirma a necessidade de ocultar a ação em vez de depender do interceptor |
| Refresh token rotacionado reapresentado | `401 POTENTIAL_SESSION_HIJACKING` → aviso de segurança em `/sign-in` (na aba que detectou e, após `DEC-009`, também nas demais abas autenticadas) |

Achados da validação que geraram correções: `DEC-009` (aviso consumido antes da recarga nas abas receptoras), `DEC-010` (retorno do vínculo para Segurança) e `DEC-011` (proxy de desenvolvimento).

## Limitação observada (fora de escopo)

Todo carregamento anônimo de uma página pública faz o bootstrap `GET /users/me` → `POST /auth/refresh` (`401`), consumindo o throttle de refresh do backend (5 por minuto por IP). Um `429` durante o bootstrap faz uma sessão válida parecer deslogada até o próximo carregamento. É um comportamento anterior a esta spec, não coberto por ela.

Também fora de escopo: duas abas do mesmo navegador iniciando OAuth Google ao mesmo tempo continuam invalidando o `state` uma da outra (#170); o frontend só impede a segunda largada dentro da mesma página.
