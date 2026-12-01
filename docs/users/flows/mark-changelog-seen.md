---
area: users
type: flow
status: current
related:
  - ../README.md
  - ../../database/schema.md
  - ../../integrations/users/mark-changelog-seen.md
  - ../../integrations/auth/get-me.md
  - ../../specs/users/changelog-seen/specs/design.md
---

# Registrar Visualização do Changelog (`last_changelog_seen_at`)

Sincroniza entre dispositivos o instante UTC da última visualização confirmada das notas de atualização ("Novidades") pelo usuário autenticado, sem armazenar o conteúdo das notas no backend.

## Gatilho e Pré-condições

- **Gatilho:** requisição HTTP autenticada `POST /users/me/changelog-seen` (sem request body), disparada quando o usuário abre ou confirma a leitura das novidades no frontend.
- **Pré-condições:**
  - sessão autenticada válida via cookie HttpOnly `accessToken`;
  - usuário existente na persistência e com e-mail verificado (segue a mesma proteção das demais mutações de perfil; usuários em `PENDING_EMAIL_VERIFICATION` recebem `403 EMAIL_VERIFICATION_REQUIRED`).

## Passo a Passo Observável

1. O backend identifica o usuário exclusivamente pela sessão autenticada (`userId`), sem aceitar identificador nem timestamp no body.
2. O usuário é carregado da persistência (ou do cache `users:id:*`, hidratando `lastChangelogSeenAt` como `null` quando a entrada ainda veio do formato da `v0.2.0`).
3. O servidor gera o instante atual em UTC (`now()`).
4. A regra de domínio aplica guarda monotônica:
   - se `lastChangelogSeenAt` for `null` ou anterior a `seenAt`, atualiza `lastChangelogSeenAt` e `updatedAt` para `seenAt`;
   - se `seenAt <= lastChangelogSeenAt` atual, mantém o valor já persistido sem retroceder.
5. A entidade é salva em `users.last_changelog_seen_at` (`timestamptz`) e o cache do usuário (`CachedUserRepository`) é invalidado e atualizado com o novo valor.
6. O endpoint responde HTTP `200 OK` com `{ object: "user.changelog_seen", lastChangelogSeenAt }`.
7. Leituras subsequentes de `GET /users/me` (e demais endpoints que retornam `UserProfileResponseDto`) refletem imediatamente o novo `lastChangelogSeenAt`.

## Regra de Corte Para Usuários Recém-Cadastrados

- Novos usuários sempre iniciam com `last_changelog_seen_at = null` no banco (sem backfill).
- O frontend calcula o ponto de corte de novidades não lidas usando `max(lastChangelogSeenAt, createdAt)` (ou `lastChangelogSeenAt ?? createdAt`), comparando `entry.publishedAt > cutoff`.
- Isso garante que usuários recém-cadastrados não vejam badges ou popups de atualizações publicadas antes de sua conta existir, preservando no backend a semântica fiel de "nunca confirmou leitura".

## Idempotência e Repetição

- Chamar `POST /users/me/changelog-seen` múltiplas vezes consecutivas (por duplo clique, retry de rede ou múltiplas abas abertas) é seguro e idempotente.
- A guarda monotônica impede que uma requisição concorrente com relógio anterior sobrescreva um timestamp mais recente já registrado.
- Como o timestamp nasce exclusivamente no servidor em UTC, não há risco de clock skew ou adulteração pelo cliente (por exemplo, envio de datas futuras).

## Tratamento de Falhas e Casos de Borda

| Cenário de Falha | Comportamento do Sistema | Estado Resultante |
| :--- | :--- | :--- |
| Sessão ausente, inválida ou expirada | Rejeita na camada de autenticação com `401 UNAUTHORIZED` | Nenhuma escrita no banco ou cache |
| Usuário com status `PENDING_EMAIL_VERIFICATION` | Rejeita com `403 EMAIL_VERIFICATION_REQUIRED` | Nenhuma escrita no banco ou cache (`GET /users/me` continua legível com `lastChangelogSeenAt: null`) |
| Usuário autenticado não encontrado na persistência | Lança `UserNotFoundError` e retorna `404 USER_NOT_FOUND` | Nenhuma escrita no banco ou cache |
| Entrada legada em Redis (`v0.2.0`) sem `lastChangelogSeenAt` | Hidrata o campo ausente como `null` sem erro e prossegue normalmente | Atualiza banco e substitui entrada no cache no formato `v0.3.0` |
| Chamadas concorrentes em duas abas/dispositivos | Guarda monotônica impede regressão do timestamp; cache é atualizado no save | Estado converge para o instante mais recente |
