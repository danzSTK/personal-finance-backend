---
area: auth
type: decision
status: current
related:
  - ../flows/google-login.md
  - ../flows/link-google-provider.md
  - ../reference/redis-keys.md
  - ../reference/cookies.md
---

# State E PKCE Do OAuth Google Ligados Ao Navegador

## Decisão

Nos dois fluxos OAuth do Google (login e vínculo), o `GoogleOAuthStateStore`
(`auth/infrastructure/cache`) é o state store do `passport-oauth2` com `pkce: true`:

- gera `state` e `nonce` aleatórios de 256 bits (base64url);
- guarda `state -> { codeVerifier, sha256(nonce), userId? }` no Redis
  (`CacheKeys.auth.googleOAuthState(flow, state)`), TTL de 10 minutos, e consome o
  registro com `GET`+`DEL` atômico (uso único);
- entrega o `nonce` ao navegador em cookie `HttpOnly`, `SameSite=Lax`, `Secure`
  conforme `AUTH_CONSTANTS.cookies.secure`, `Path` restrito ao callback do fluxo,
  10 minutos (`AUTH_CONSTANTS.cookies.googleOAuthState`);
- no callback, rejeita antes de trocar o `code` quando o `state` é ausente,
  malformado, desconhecido, expirado ou reutilizado, ou quando o cookie falta ou
  não corresponde ao `nonce` guardado (comparação em tempo constante);
- no vínculo, também exige que o usuário do cookie `accessToken` seja o `userId`
  associado ao `state`.

## Motivos

- O callback é público (`@IsPublic`) e uma navegação GET; sem ligar o `state` ao
  navegador, quem concluiu o fluxo com a própria conta Google consegue fazer outra
  pessoa abrir a URL do callback (login CSRF: a vítima recebe a sessão do atacante)
  ou consentir um vínculo iniciado por outro usuário (link CSRF).
- Não há `express-session`: o estado fica no Redis e o vínculo com o navegador é o
  cookie. `SameSite=Lax` é suficiente porque o retorno do Google é navegação
  top-level GET; `Path` restrito evita enviar o cookie a outras rotas.
- O `code_verifier` nunca sai do servidor: o PKCE protege a troca do código mesmo
  se a URL do callback vazar.
- Expiração curta e uso único limitam a janela de replay.

## Regras e consequências

- Erros de vínculo: `missing_state` (sem `state`), `invalid_state` (qualquer outra
  rejeição do `state`, do cookie ou da sessão) e `google_provider_conflict`. No
  login, toda rejeição vira `google_oauth_failed`. O motivo detalhado
  (`MissingState`, `InvalidState`, `BrowserMismatch`, `SessionMismatch`) só aparece em log.
- Iniciar o mesmo fluxo duas vezes no mesmo navegador invalida a primeira
  tentativa (o cookie é sobrescrito); o usuário reinicia o fluxo.
- Navegadores que bloqueiem cookies de primeira parte impedem o login Google.
- Chaves antigas `auth:google-link:{state}` deixam de ser lidas e expiram sozinhas
  em até 10 minutos; um vínculo iniciado antes do deploy precisa ser reiniciado.
- Falha de Redis no início ou no callback não emite `state` nem aceita o callback
  (erro tratado pelo fluxo global de erros).
