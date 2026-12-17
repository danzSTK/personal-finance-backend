---
area: auth
feature: auth-error-contract-v2
type: spec-decisions
status: current
last_reviewed: 2026-12-10
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
  - ../../../../auth/decisions/sign-in-notice-and-security-session-end.md
---

# Decisões — adaptação ao contrato de erros de auth v2

## DEC-001 — Aviso inline na página de sign-in em vez de toast

Status: accepted

Problem:
Hoje `AuthCallbackPage` mostra um toast genérico e volta ao login. Para `account_link_required` o usuário precisa de uma **instrução acionável** (entrar com a senha e vincular o Google em Configurações > Segurança), e para sessão encerrada por segurança precisa entender por que foi deslogado. Um toast some em segundos, não é relido, atrapalha leitores de tela e é perdido se a página recarregar após o redirecionamento.

Decision:
Os erros de callback e o fim de sessão por segurança viram um **aviso persistente exibido inline** na página de sign-in (`ui/alert`), com título e descrição fixos. O toast deixa de ser usado para esses casos. Falhas de `/users/me` após um callback bem-sucedido continuam como erro de sessão pelos mecanismos existentes.

Alternativas descartadas:

- **Manter o toast com copy específica:** efêmero e não acionável; `account_link_required` exige texto longo.
- **Página dedicada de erro de callback:** nova rota para uma mensagem de duas linhas e perda do formulário de login, que é a ação de recuperação.
- **`ApiErrorAlert` com código sintético:** o aviso não é erro de API; fabricaria `code` inexistente e acoplaria o catálogo de erros a redirects.

Consequences:
A recuperação (formulário de e-mail e senha) fica ao lado da explicação. Exige estado que atravessa a navegação (`DEC-002`) e que o aviso seja renderizado pela página de sign-in.

## DEC-002 — Store persistido em `sessionStorage` em vez de parâmetro de URL

Status: accepted

Problem:
O aviso precisa chegar ao sign-in vindo de três origens: o callback Google (navegação SPA), a aba que detectou o hijacking no interceptor Axios (fora de React) e abas receptoras de `session-ended` (que redirecionam com `window.location.href`, recarga completa). Um parâmetro de URL exigiria que cada origem montasse a URL certa, expõe o motivo em histórico/compartilhamento/logs, é editável e permitiria forjar um aviso por link, e se perderia no alias `/login` ou em redirecionamentos intermediários.

Decision:
Um único mecanismo: `useSignInNoticeStore` (Zustand + `persist` em `sessionStorage`), com `setNotice` e `consumeNotice`. As três origens apenas chamam `setNotice`; a página de sign-in consome. `sessionStorage` é por aba e sobrevive à recarga completa, que é exatamente o caso do receptor de `session-ended`. O motivo viaja entre abas no próprio `BroadcastChannel` (`reason: 'security'`), e cada aba grava o aviso no **seu** `sessionStorage`.

Alternativas descartadas:

- **Parâmetro `?notice=` no sign-in:** vazamento em histórico, forjável por link, múltiplas origens montando URL.
- **`localStorage`:** compartilhado entre abas e entre sessões, exibiria o aviso na aba errada ou muito depois.
- **Estado em memória (Zustand sem persistência):** perdido na recarga completa do receptor de `session-ended` e na recarga manual.

Consequences:
Um caminho único e testável; nenhum dado do usuário ou token no storage. Avisos são consumidos uma única vez; um aviso nunca exibido (aba fechada antes) some com a aba. O store de auth passa a depender do store do aviso (mesmo módulo).

## DEC-003 — Sem pré-preenchimento de e-mail em `account_link_required`

Status: accepted

Problem:
A issue sugere "levar ao login com o e-mail preenchido, se possível". O redirect `GET /auth/google/callback → /auth/callback?error=account_link_required` não carrega o e-mail (`personal-finance-backend:docs/integrations/auth/oauth-google.md`) e o frontend não tem como obtê-lo sem sessão.

Decision:
Não pré-preencher. A descrição do aviso orienta a entrar com a senha. Se o backend passar a incluir o e-mail no redirect, avaliar o prefill numa spec própria (em query string, o e-mail seria PII em URL/histórico).

Consequences:
O usuário digita o e-mail uma vez. Nenhum dado pessoal é extraído de parâmetros de redirect.

## DEC-004 — Ocultar (e não apenas desabilitar) ações para conta pendente

Status: accepted

Problem:
Conta `PENDING_EMAIL_VERIFICATION` recebe `403 EMAIL_VERIFICATION_REQUIRED` em vincular Google, vincular e-mail/senha, alterar senha e no status de troca de senha. O vínculo Google é aberto por **navegação** do navegador, então o interceptor Axios não vê o `403` e o usuário cai numa página com JSON bruto. Controles desabilitados ainda seriam focáveis/lidos, sugeririam que ficam disponíveis depois do mesmo jeito, e exigiriam que cada um bloqueasse corretamente.

Decision:
Para conta pendente, `SecuritySettings` **não renderiza** vincular Google, vincular e-mail/senha nem alterar senha, e não consulta `GET /auth/password/change/status`. Em vez disso mostra um alerta único com a orientação e a ação **Verificar e-mail** para `AUTH_ROUTES.emailVerificationPending`. O handler de vínculo Google também retorna cedo (defesa em profundidade). Sessões ativas continuam disponíveis (liberadas no backend para conta pendente).

Alternativas descartadas:

- **Desabilitar com tooltip:** superfície maior de erro (um controle esquecido reabre a navegação para JSON) e pior acessibilidade.
- **Reagir ao `403` depois:** impossível no vínculo Google (navegação) e gera requisições previsivelmente rejeitadas.

Consequences:
O gate usa apenas o `status` do usuário já carregado. Se o backend liberar alguma dessas ações para pendentes, a UI precisa ser revista. Complementa a política fail-closed de [`DEC-AUTH-008`](../../../../auth/decisions/provider-derived-capability.md) e a capacidade limitada de [`DEC-AUTH-005`](../../../../auth/decisions/pending-session-capability.md).

## DEC-005 — Aviso de segurança só para `POTENTIAL_SESSION_HIJACKING`

Status: accepted

Problem:
`INVALID_REFRESH_TOKEN` (sessão ausente, expirada ou encerrada por logout) é o fim de sessão cotidiano; mostrar "encerrada por segurança" para ele alarmaria o usuário sem motivo e contradiria logout explícito em outra aba.

Decision:
O refresh `401` decide o motivo pelo `code` da resposta: `POTENTIAL_SESSION_HIJACKING` → `logout('security')` (aviso local e `reason: 'security'` no broadcast); qualquer outro `401` → `logout()` como antes ([`DEC-AUTH-014`](../../../../auth/decisions/cross-tab-refresh-coordination.md)). A regra "só `401` é terminal" é preservada.

Consequences:
O `session-ended` ganha o campo opcional `reason`; abas no bundle anterior ignoram o campo e continuam funcionando sem o aviso (risco residual de rollout já aceito).

## DEC-006 — Limite de `page` ignorado no parser de URL (não clamp)

Status: accepted

Problem:
O backend responde `400` para `page > 10000`. Uma URL editada ou antiga com `page=999999` quebraria a listagem com erro.

Decision:
Os parsers de URL tratam `page > 10000` como valor inválido e usam o padrão (`page = 1`), mesma regra que já vale para `page` não numérico. A constante vive em `src/shared/config/pagination.ts`.

Alternativas descartadas:

- **Clamp para `10000`:** abriria uma página quase certamente vazia.
- **Deixar o `400` aparecer:** erro evitável por entrada do usuário na URL.

Consequences:
Nenhuma requisição `400` por paginação via URL. Paginação normal nunca chega perto de `10000`.

## DEC-007 — `PAYLOAD_TOO_LARGE` passa a ser genérico; `BAD_REQUEST` e `UNSUPPORTED_MEDIA_TYPE` compartilham copy

Status: accepted

Problem:
`PAYLOAD_TOO_LARGE` estava mapeado como erro de avatar. O backend agora o devolve para qualquer corpo acima de 100 KB, rejeitado antes do roteamento, e o avatar já tem código próprio (`AVATAR_FILE_TOO_LARGE`).

Decision:
`PAYLOAD_TOO_LARGE` usa copy genérica ("Conteúdo grande demais"); `AVATAR_FILE_TOO_LARGE` mantém a copy específica de 5 MB. `UNSUPPORTED_MEDIA_TYPE` e o novo `BAD_REQUEST` (`400` de request malformada rejeitada antes do roteamento, `details: null`) usam a mesma copy genérica ("Não foi possível enviar estes dados" / "Atualize a página e tente novamente."), pois ambos indicam request que o usuário não consegue corrigir editando campos. `PAYLOAD_TOO_LARGE` vive no bloco global de plataforma com recuperação `correct-fields`.

Consequences:
O usuário não vê "avatar" em falhas que não são de avatar. Os testes de `resolveApiError` cobrem os dois contextos.

## DEC-008 — `VALIDATION_ERROR` sem `details.fields` em leitura mostra falha de carregamento

Status: accepted

Problem:
Com validação de entrada mais estrita (`400` para `page` e `:id` inválidos, por exemplo), uma query de leitura pode receber `VALIDATION_ERROR` sem `details.fields`. A copy "Corrija os campos destacados" não faz sentido numa lista ou detalhe sem campos.

Decision:
Em contextos de leitura (`*.list`, `*.detail`, `*.get`, `*.overview`, `accounts.summary`, `accounts.templates`, `categories.metadata`, `auth.sessions.list`, `transactions.attachments.list`), `VALIDATION_ERROR` sem campos resolve para a copy de falha de carregamento do contexto. Contextos de formulário permanecem inalterados.

Consequences:
O painel de erro de leitura oferece "tentar novamente" coerente; formulários seguem com erros de campo.

## DEC-009 — Receptor de `session-ended` usa `persist.clearStorage()` e não `clearAuth()`

Status: accepted (supersede o detalhe "`clearAuth()` + redirecionamento" de `DEC-003` e do design de `cross-tab-session-refresh`)

Problem:
Validação em navegador real mostrou que a aba autenticada que recebia `session-ended` com `reason: 'security'` gravava o aviso e chamava `clearAuth()` antes de `window.location.href = /sign-in`. `clearAuth()` zera o estado em memória; o guard da rota reagia e re-renderizava a página que estava saindo para `/sign-in` (navegação SPA), cujo `SignInForm` **consumia** o aviso (`consumeNotice`) antes de a recarga ser efetivada. A aba recarregada abria sem aviso.

Decision:
O receptor, em aba autenticada, grava o aviso (se `reason: 'security'`), chama `useAuthStore.persist.clearStorage()` (remove só a sessão persistida em `sessionStorage`, sem alterar o estado em memória) e define `window.location.href = AUTH_ROUTES.signInAlias`. Não chama `clearAuth()`: a recarga completa descarta o estado em memória de qualquer forma e a página que sai não re-renderiza.

Consequences:
O aviso chega intacto à página recarregada. A aba continua sem credenciais após a recarga porque o storage persistido foi limpo. O estado em memória da aba permanece "autenticado" até a recarga (instantes); nenhuma requisição nova deve ser feita nesse intervalo. `logout()` (aba emissora) continua limpando o estado normalmente.

## DEC-010 — Retorno do vínculo Google em `/settings/security`

Status: accepted

Problem:
`LinkProviderCallbackPage` voltava para `/settings` (que no desktop redireciona para `/settings/account`), mas o vínculo começa em Segurança.

Decision:
Sucesso, erro (sem janela de origem) e ausência de parâmetros navegam com `replace` para `AUTH_ROUTES.settingsSecurity` (`/settings/security`). Com janela de origem (popup) o resultado continua indo por `postMessage` (`auth:google-link-success` / `auth:google-link-error`) e a janela fecha. No erro sem opener, a mensagem de `GOOGLE_LINK_ERROR_MESSAGES` aparece como toast (superfície não bloqueante; a ação de tentar de novo está na própria tela de Segurança).

Consequences:
O usuário vê o resultado no contexto de onde iniciou. O toast do erro de vínculo permanece (a regra de aviso inline aplica-se apenas ao sign-in, `DEC-001`).

## DEC-011 — Proxy de desenvolvimento com `htmlBypass` em `/auth` e `/users`

Status: accepted

Problem:
O OAuth redireciona o navegador para `FRONTEND_URL/auth/callback` e `/auth/link`. No `vite.config.ts` as entradas `/auth` e `/users` do proxy não tinham `bypass`, então essas navegações (que pedem `text/html`) eram encaminhadas ao backend (`localhost:3000`) e renderizavam um JSON `404` em desenvolvimento. As demais entradas já usavam `htmlBypass`.

Decision:
`/auth` e `/users` passam a usar o mesmo `htmlBypass` das demais entradas: requisições com `Accept: text/html` retornam `/index.html` (SPA) e chamadas XHR/fetch seguem para o backend.

Consequences:
O fluxo OAuth e os links de vínculo funcionam em dev local. Requisições de navegação direta a endpoints `GET /auth/...` com `Accept: text/html` (por exemplo `GET /auth/google` aberto como navegação) também seriam atendidas pela SPA: o botão de login Google deve continuar a navegar para a URL absoluta do backend (`SocialButton` usa a base configurada), não para o caminho relativo.

## DEC-012 — Espelhar a regra de `firstName` no cliente em vez de só mapear o `400`

Status: accepted

Problem:
O backend (#180) passou a validar `firstName` (aparado, 2–50 e `/^(?!.*\b(?:https?|www)\b)[\p{L}\p{M}]+(?:[ '’-][\p{L}\p{M}]+)*$/iu`) em `POST /auth/sign-up` e `PATCH /users/me`, e o `userName` do cadastro para 3–50 com `[a-zA-Z0-9_-]`. O frontend validava `firstName` só por tamanho e aceitava `userName` até 100 caracteres sem hífen: entradas comuns (`João2`, `Ana  Maria`, `www`) passariam no formulário e voltariam como `400 VALIDATION_ERROR`, e contas antigas com nome inválido só descobririam a regra depois de um round-trip.

Decision:
Um schema Zod compartilhado de `firstName` (`trim`, 2–50, a mesma regex com flags `iu`) é usado por `signUpSchema` e `updateProfileSchema`, com a mensagem "Use apenas letras, espaços, hífen ou apóstrofo, até 50 caracteres". `signUpSchema.userName` passa a 3–50 com `/^[a-zA-Z0-9_-]+$/`. O `400 VALIDATION_ERROR` do servidor continua tratado por `applyApiFieldErrors` como rede de segurança (o backend segue sendo a autoridade). `lastName` (2–255) e `updateUsernameSchema` não mudam. O frontend não corrige nomes antigos: o erro aparece ao salvar o perfil.

Alternativas descartadas:

- **Só mapear o `400` do servidor:** o usuário digita, envia e só então vê o erro; a copy vem do servidor (que o frontend não exibe) ou cairia na genérica "Corrija os campos destacados" sem dizer a regra; duas telas (cadastro e perfil) mostrariam falhas diferentes.
- **Mensagens por tipo de falha (dígitos, `www`, separador duplo):** a regex do servidor é única e opaca; mensagens específicas obrigariam reimplementar e manter cada ramo. Uma mensagem de regra única é suficiente e honesta.
- **Normalizar o valor (colapsar espaços, remover dígitos):** alteraria silenciosamente o nome civil do usuário.

Consequences:
A regra existe em dois lugares (backend e frontend) e precisa acompanhar mudanças de `user.constants.ts`; o `400` do servidor evita que uma divergência vire falha muda. Contas antigas com `firstName` inválido continuam funcionando, mas só salvam o perfil depois de corrigi-lo, pois o schema valida o formulário inteiro. Registrado também como [`DEC-AUTH-016`](../../../../auth/decisions/profile-and-google-start-guards.md).

## DEC-013 — Desabilitar o botão Google após o clique (e não debounce)

Status: accepted

Problem:
O backend (#170) amarra o `state` do OAuth ao navegador: um segundo "Continuar com Google" ou "Vincular Google" no mesmo navegador invalida a primeira largada, que termina em `error=google_oauth_failed`. Um duplo clique, ou um segundo clique enquanto a navegação para o Google carrega, derrubaria um fluxo que estava indo bem, com uma mensagem de falha que o usuário não causou conscientemente.

Decision:
Os botões "Continuar com Google" (`SocialButton`) e "Vincular Google" (`SecuritySettings`) ficam `disabled` a partir do primeiro clique. Um listener de `pageshow` com `event.persisted === true` os reabilita quando o navegador restaura a página do bfcache (usuário voltou do consentimento sem concluir). `/auth/link?error=invalid_state` mantém a mensagem existente.

Alternativas descartadas:

- **Debounce/throttle do clique:** só protege dentro de uma janela de tempo; um clique depois da janela, ainda com a navegação em andamento, reinicia o OAuth e invalida o `state`. Também adiciona temporização para testar.
- **Reabilitar por timeout:** adivinha a duração da navegação e reabre a corrida; o sinal confiável de que a página voltou é o bfcache (`pageshow` `persisted`).
- **Deixar o `google_oauth_failed` aparecer:** já tratado, mas é uma falha evitável causada pelo próprio fluxo da UI.
- **Coordenar abas (`BroadcastChannel`/lock) para impedir OAuth concorrente:** complexidade fora de proporção; o caso de duas abas do mesmo navegador iniciando OAuth em paralelo é raro e já termina numa mensagem recuperável.

Consequences:
Sem `pageshow`, o botão ficaria preso desabilitado quando o usuário volta pelo bfcache, por isso o reset é obrigatório. O estado desabilitado é local ao componente (nenhum store). Duas abas iniciando OAuth em paralelo continuam possíveis e recuperáveis (tentar de novo).
