---
area: notifications
feature: changelog-and-notifications
type: spec-requirements
status: current
last_reviewed: 2026-12-02
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../architecture/api-error-handling.md
  - ../../../../design-system/danfy-finance-design-system.md
  - ../../../../auth/README.md
---

# Requirements — Central de Notificações, Novidades (Changelog) e Popup de Release

## 1. Objetivo

Entregar no frontend da **Danfy Finance** a experiência completa de **Notificações e Novidades de produto**, conectada ao contrato de leitura persistida do backend (`users.last_changelog_seen_at`), permitindo:

1. Exibir um catálogo estático, visual e escaneável das atualizações do Danfy (com destaque dedicado para a `v0.3.0`, suporte a demonstrações animadas em vídeo/GIF leve e histórico das versões anteriores `v0.2.0` e `v0.1.0`);
2. Disponibilizar a nova aba/página **`/notifications`** (estruturada para abrigar novidades de produto hoje e alertas futuros da conta sem redesenho);
3. Oferecer no desktop um **Popover de resumo** na barra lateral (sininho com badge + lista resumida + ação *"Marcar tudo como lido"* + link *"Ver todas"*), e no mobile um ponto de entrada com indicador no menu **Mais**;
4. Exibir automaticamente um **popup "O que há de novo"** apenas quando houver uma release não lida marcada para destaque (`announcementMode: 'modal'`), sincronizando a leitura entre dispositivos via `POST /users/me/changelog-seen`.

## 2. Contexto e Fontes

- Contrato backend (PR #153):
  - `personal-finance-backend:docs/integrations/auth/get-me.md` (`lastChangelogSeenAt: string | null`, `createdAt: string`)
  - `personal-finance-backend:docs/integrations/users/mark-changelog-seen.md` (`POST /users/me/changelog-seen`, sem body, `200 OK` com `{ object: "user.changelog_seen", lastChangelogSeenAt }`)
  - `personal-finance-backend:docs/specs/users/changelog-seen/specs/requirements.md`
  - `personal-finance-backend:docs/specs/users/changelog-seen/specs/decisions.md`
- Arquitetura e padrões do frontend:
  - `docs/architecture/module-boundaries.md`
  - `docs/architecture/api-error-handling.md`
  - `docs/design-system/danfy-finance-design-system.md`
  - `docs/design-system/material-3-reference.md`
  - `src/features/auth/AGENTS.md` e `src/shared/AGENTS.md`

## 3. Escopo (In Scope)

- Atualização do contrato de usuário em `auth` para incluir `lastChangelogSeenAt: string | null` e a mutação `POST /users/me/changelog-seen` sincronizando TanStack Query e `useAuthStore`.
- Novo módulo acíclico `src/features/notifications/` contendo:
  - catálogo estático tipado das releases (`v0.3.0` em destaque rico com slots prontos para vídeo/GIF e CTAs; `v0.2.0` e `v0.1.0` em formato editorial texto + imagem opcional);
  - motor puro de cálculo de data de corte (`cutoff`), contagem de não lidas e elegibilidade de popup;
  - componente de mídia `ChangelogMediaPreview` com suporte a vídeo curto em loop (`.webm` / `.mp4`), `.gif`, imagem estática (`.webp` / `.png`), `poster`, lazy-play por visibilidade, `prefers-reduced-motion` e fallback visual elegante caso o arquivo ainda não tenha sido gravado/carregado;
  - **Popover de Notificações** na sidebar desktop (`AuthAppShell`) com badge de não lidas, resumo recente, botão *"Marcar tudo como lido"* e link *"Ver todas as notificações"*;
  - indicador de não lidas e item **Notificações** no `Sheet` **Mais** da navegação mobile (`AuthAppShell`);
  - página dedicada **`/notifications`** com filtros sincronizados na URL, busca, destaque visual dos itens novos da visita atual, marcação automática ao abrir **e** botão manual *"Marcar tudo como lido"* (inclusive para retry em caso de falha);
  - **Popup automático "O que há de novo"** (Dialog no desktop, Drawer/Bottom Sheet no mobile) com suporte a carrossel de slides para releases com múltiplos destaques (`v0.3.0`).
- Separação preservada entre `/notifications` (central de notificações/novidades) e `/settings/notifications` (preferências futuras de alertas).
- Testes automatizados (Vitest + Testing Library), incluindo validação de integridade do catálogo estático (`publishedAt` UTC válido e nunca futuro).
- Atualização da documentação viva (`docs/notifications/`, `src/features/notifications/AGENTS.md`, `docs/auth/`, `docs/architecture/module-boundaries.md` e `docs/README.md`).

## 4. Fora de Escopo (Out of Scope)

- Backend ou CRUD de notificações dinâmicas (alertas de vencimento, transações pendentes ou push/email notifications).
- Rastreamento de leitura individual por item (o backend persiste exclusivamente o cursor monotônico `lastChangelogSeenAt`).
- Alteração de `/settings/notifications` para gerenciar preferências persistidas no backend.
- Gravação definitiva dos arquivos binários `.webm`/`.mp4` reais da tela (esta entrega cria toda a estrutura de mídia, pasta `public/changelog/v0-3-0/`, guia/comando de conversão `ffmpeg` e fallback visual de alta qualidade para que os vídeos/GIFs possam ser adicionados diretamente sem mudar código).

## 5. Regras de Negócio e Contrato Temporal

### RN-01 — Cálculo da data de corte (`cutoff`) e itens não lidos
- WHEN o usuário autenticado possuir `createdAt` (ISO 8601 UTC) e `lastChangelogSeenAt` (`string | null`)
- THE SYSTEM SHALL calcular `cutoff = max(lastChangelogSeenAt, createdAt)` (quando `lastChangelogSeenAt` for `null` ou inválido, `cutoff = createdAt`).
- WHEN uma release do catálogo possuir `publishedAt > cutoff` (comparação estrita em instante UTC)
- THE SYSTEM SHALL considerá-la **não lida**.
- IF `createdAt` estiver ausente ou inválido
- THEN THE SYSTEM SHALL falhar fechado (`unreadCount = 0`, sem badge e sem popup).

### RN-02 — Proteção para usuários recém-cadastrados
- WHEN um usuário acabar de se cadastrar (`lastChangelogSeenAt: null` e `createdAt >= release.publishedAt`)
- THE SYSTEM SHALL exibir `0` não lidas, sem badge e sem abrir popup automático, mantendo todo o histórico acessível manualmente em `/notifications`.

### RN-03 — Elegibilidade do Popup Automático ("O que há de novo")
- WHEN todas as condições abaixo forem verdadeiras:
  1. usuário autenticado com `status === 'ACTIVE'` (nunca em `PENDING_EMAIL_VERIFICATION`, `BLOCKED` ou `PENDING_PROFILE`);
  2. rota atual está dentro do shell autenticado e **não** é `/notifications`;
  3. existe ao menos 1 release não lida com `announcementMode === 'modal'`;
  4. a release selecionada ainda não foi dispensada na sessão atual do navegador;
- THE SYSTEM SHALL exibir automaticamente o popup da release `'modal'` mais recente.
- IF existirem apenas releases não lidas com `announcementMode === 'feed'`
- THEN THE SYSTEM SHALL exibir apenas os indicadores/badges e **não** abrir o popup automático.

### RN-04 — Gatilhos de marcação de leitura (`POST /users/me/changelog-seen`)
- WHEN o usuário fechar o popup automático (botão *"Entendi"* / *"Concluir"*, `X`, `Escape`, backdrop ou clique em CTA / *"Ver todas as notificações"*)
- THE SYSTEM SHALL disparar `POST /users/me/changelog-seen` sem body (se o usuário estiver `ACTIVE` e houver não lidas) e registrar dispensa na sessão local para evitar reabertura em loop.
- WHEN o usuário abrir o **Popover** na sidebar desktop
- THE SYSTEM SHALL exibir o resumo das notificações sem zerar automaticamente a leitura, permitindo ao usuário acionar *"Marcar tudo como lido"* manualmente ou navegar para `/notifications`.
- WHEN o usuário abrir a página **`/notifications`** com `status === 'ACTIVE'` e `unreadCount > 0`
- THE SYSTEM SHALL preservar o `cutoff` original da visita em estado local (para manter o selo visual `"Novo"` durante a leitura) e disparar automaticamente `POST /users/me/changelog-seen` uma única vez por visita.
- WHEN o usuário clicar explicitamente em **"Marcar tudo como lido"** (no Popover ou na página `/notifications`)
- THE SYSTEM SHALL disparar `POST /users/me/changelog-seen` e sincronizar o estado de leitura imediatamente após a resposta `200`.

### RN-05 — Sincronização monotônica de cache local
- WHEN `POST /users/me/changelog-seen` retornar `200 OK` com `{ object: "user.changelog_seen", lastChangelogSeenAt }`
- THE SYSTEM SHALL atualizar imediatamente o cache TanStack Query (`AUTH_QUERY_KEYS.user`) e o `useAuthStore`, garantindo comportamento monotônico (nunca regredir `lastChangelogSeenAt` para um instante anterior ao já presente em memória).

### RN-06 — Integridade do catálogo estático
- Todas as entradas estáticas do catálogo SHALL declarar `publishedAt` em ISO 8601 UTC (`...Z`), igual ou anterior ao instante real de publicação (nunca datas futuras).
- Releases devem estar ordenadas da mais recente para a mais antiga e possuir `id` e `version` únicos.

### RN-07 — Mídia animada ("GIFs" / vídeos em loop) e acessibilidade de movimento
- WHEN um destaque declarar mídia `video` (`.webm` / `.mp4`), `gif` ou `image`
- THE SYSTEM SHALL renderizar o container com proporção fixa (`aspect-video` / `16:9`) para evitar layout shift.
- WHEN a preferência do sistema for `prefers-reduced-motion: reduce`
- THE SYSTEM SHALL não reproduzir vídeo automaticamente, exibindo o `poster` (ou frame inicial) e controle explícito de reproduzir/pausar.
- WHEN o arquivo de mídia não existir ainda ou falhar ao carregar
- THE SYSTEM SHALL renderizar um preview visual estilizado com tokens Danfy Dark (sem ícone quebrado de imagem/vídeo).

## 6. Fluxos Principais e Alternativos

### Fluxo 1 — Release importante (`v0.3.0`) para usuário recorrente
1. Usuário entra no `/dashboard` (ou outra rota autenticada); `GET /users/me` retorna `status: 'ACTIVE'` e `lastChangelogSeenAt` anterior à `v0.3.0` (ou `null` com `createdAt` anterior).
2. `WhatsNewDialog` abre automaticamente exibindo os destaques da `v0.3.0` em carrossel (com mídia/demo, tag, descrição e CTA opcional).
3. Usuário navega pelos slides (ou fecha direto) e clica em *"Concluir"*, *"Testar leitor de NFC-e"* ou *"Ver todas as notificações"*.
4. O popup fecha imediatamente, dispara `POST /users/me/changelog-seen`, atualiza o cache local e zera o badge de não lidas.

### Fluxo 2 — Resumo rápido pelo Popover na sidebar desktop
1. Usuário vê o botão **Notificações** na sidebar com badge numérico (ex.: `1` ou `3`) ou dot quando recolhida.
2. Clica no botão → abre `NotificationsBellPopover` com as notificações mais recentes, destaque `"Novo"` nas não lidas, botão *"Marcar tudo como lido"* e link *"Ver todas as notificações"*.
3. Usuário pode:
   - clicar em *"Marcar tudo como lido"* para zerar sem sair da tela atual;
   - clicar em um item específico para ir a `/notifications?release=<id>`;
   - clicar em *"Ver todas as notificações"* para ir a `/notifications`.

### Fluxo 3 — Acesso mobile e página `/notifications`
1. No mobile, o botão **Mais** exibe um ponto indicador quando há não lidas; ao abrir o `Sheet`, o primeiro item é **Notificações** com contador de não lidas.
2. Ao acessar `/notifications`, o sistema congela `initialCutoffMs` para destacar os cards novos da visita e dispara automaticamente `POST /users/me/changelog-seen`.
3. Usuário pode filtrar por categoria (`Todas`, `Novidades`, `Melhorias`, `Correções`), buscar por texto (sincronizados na URL) e clicar nos CTAs para experimentar os recursos.

### Fluxo 4 — Falha de rede ou erro da API ao marcar como lido
1. Se `POST /users/me/changelog-seen` falhar por rede/5xx:
   - **No Popup:** o popup permanece fechado e marcado como dispensado na sessão para não bloquear o usuário; um feedback breve (`showApiErrorToast`) informa que não foi possível sincronizar agora e o badge permanece para nova tentativa.
   - **No Popover / Página `/notifications`:** um `ApiErrorAlert` inline (sem expor mensagens/códigos brutos do backend) aparece na área afetada e o botão **"Marcar tudo como lido"** permanece disponível para retentativa manual.
2. Se retornar `401 UNAUTHORIZED`: o interceptor central de `auth.api.ts` executa a fila de refresh ou encerra sessão.
3. Se retornar `403 EMAIL_VERIFICATION_REQUIRED`: o interceptor central redireciona para `/email-verification-pending` (além da guarda preventiva `status === 'ACTIVE'`).

## 7. Estados Obrigatórios de Interface

- **Loading (bootstrap do usuário):** enquanto `user` não estiver disponível, nenhum popup abre e nenhum badge falso é exibido.
- **Pending (mutação `markChangelogSeen`):** botão *"Marcar tudo como lido"* exibe estado desabilitado + indicador de carregamento sem travar a leitura do feed.
- **Empty (filtros/busca sem correspondência em `/notifications`):** estado vazio claro explicando que nenhuma notificação corresponde aos filtros ativos + botão *"Limpar filtros"*.
- **Tudo em dia (`unreadCount === 0`):** no Popover e na página `/notifications`, exibe lista histórica completa normalmente com indicação discreta de que tudo já foi lido (sem esconder o histórico!).
- **Erro de sincronização:** `ApiErrorAlert` acionável na página/popover ou toast breve ao fechar o popup, com opção de retry.

## 8. Acessibilidade e Responsividade

- Navegação completa por teclado em `Popover`, `Dialog`/`Drawer`, `Carousel` (setas/botões), filtros e cards de mídia.
- Retorno de foco ao botão disparador ao fechar o Popover/Dialog; suporte a `Escape`.
- Contraste WCAG 2.2 AA usando exclusivamente tokens semânticos Danfy Dark (`bg-card`, `bg-secondary`, `border-border`, `text-foreground`, `text-muted-foreground`, `primary`, `state-info`, `state-income`, `state-warning`, `destructive`).
- Nunca depender apenas de cor para indicar status: combinar badge/ponto com rótulo textual (`"Novo"`, `"Novidade"`, `"Melhoria"`, `"Correção"`, `aria-label` com contagem de não lidas).
- Respeito a `prefers-reduced-motion: reduce` em vídeos/animações e layout mobile-first (`360px+`) sem overflow horizontal.

## 9. Casos de Borda

- **Duas abas abertas / múltiplos dispositivos:** `POST /users/me/changelog-seen` é idempotente e monotônico no backend; ao recarregar ou revalidar `/users/me`, ambas convergem.
- **Múltiplas releases acumuladas não lidas (ex.: usuário ficou meses fora):** o popup mostra a release `'modal'` mais recente (sem empilhar vários modais) e oferece link *"Ver todas as notificações"* para o restante.
- **Usuário abre `/notifications` diretamente via URL com `release=v0-3-0` não lida:** não abre o popup em cima da página `/notifications`; rola/destaca a release alvo e marca como lido.
- **Usuário em `PENDING_EMAIL_VERIFICATION`:** nunca dispara `POST /users/me/changelog-seen` e nunca abre popup.
- **Logout seguido de login com outra conta no mesmo navegador:** o estado de dispensa em sessão é chaveado por `user.id` e limpo no `logout()` (que limpa `sessionStorage`).

## 10. Critérios de Aceite

- [ ] `GET /users/me` hidrata `lastChangelogSeenAt` em `User` (TanStack Query e `useAuthStore`).
- [ ] `resolveChangelogCutoffMs` e `getUnreadReleases` respeitam `max(lastChangelogSeenAt, createdAt)` e protegem usuários recém-cadastrados.
- [ ] Usuários `ACTIVE` com release `'modal'` não lida veem o popup automaticamente uma vez (Dialog desktop / Drawer mobile), com carrossel funcional para `v0.3.0`.
- [ ] Releases `'feed'` não abrem popup automático, apenas badge e entrada na central.
- [ ] Sidebar desktop exibe o sininho com badge/dot e abre `NotificationsBellPopover` com resumo, *"Marcar tudo como lido"* e *"Ver todas as notificações"*.
- [ ] Mobile exibe dot no botão **Mais** e item **Notificações** com badge no `Sheet`.
- [ ] Página `/notifications` exibe histórico completo (`v0.3.0` rica + `v0.2.0` e `v0.1.0` editoriais), filtros sincronizados na URL, destaque `"Novo"` preservado durante a visita, auto-mark na abertura e botão manual *"Marcar tudo como lido"*.
- [ ] `ChangelogMediaPreview` suporta vídeo loop (`.webm`/`.mp4`), `.gif`, imagem, `prefers-reduced-motion`, controle play/pause e fallback estilizado sem mídia quebrada.
- [ ] Erros de `POST /users/me/changelog-seen` são tratados via `src/shared/errors` sem expor copy técnica do backend e sem travar o fechamento do popup.
- [ ] `npm run test`, `npm run lint` e `npm run build` passam com zero erros/warnings e documentação viva está sincronizada.
