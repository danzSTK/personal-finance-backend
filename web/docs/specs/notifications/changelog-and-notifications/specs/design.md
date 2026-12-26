---
area: notifications
feature: changelog-and-notifications
type: spec-design
status: current
last_reviewed: 2026-12-02
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../architecture/api-error-handling.md
  - ../../../../design-system/danfy-finance-design-system.md
  - ../../../../design-system/material-3-reference.md
---

# Design — Central de Notificações, Novidades (Changelog) e Popup de Release

## 1. Arquitetura e Fronteiras de Módulo

Para preservar o grafo acíclico definido em `docs/architecture/module-boundaries.md` (mesmo padrão validado por `src/features/fiscal-notes/`), criaremos um módulo isolado **`src/features/notifications/`** que **não importa** de `auth`, `accounts`, `categories`, `transactions` ou `fiscal-notes`.

```mermaid
flowchart TD
  App["src/app (routes + NotificationsRoutePage)"] --> Auth["src/features/auth (AuthAppShell, useUser, useMarkChangelogSeen)"]
  App --> Notifications["src/features/notifications (index.ts)"]
  Auth --> Notifications
  Notifications --> Shared["src/shared (ui, errors, utils, hooks)"]
```

- **`src/features/notifications/`** consome apenas `@/shared/*`, APIs nativas (`Intl.DateTimeFormat('pt-BR', ...)`) e pacotes externos (`lucide-react`, `react`).
- **`src/features/auth/`** mantém o contrato HTTP do recurso `/users/me` e `/users/me/changelog-seen` (`User.lastChangelogSeenAt`, `AUTH_API_ENDPOINTS.markChangelogSeen`, `useMarkChangelogSeen`) e conecta `AuthAppShell` aos componentes públicos de `@/features/notifications` (`NotificationsBellPopover`, `WhatsNewModal`, `getChangelogNotificationState`).
- **`src/app/pages/NotificationsRoutePage.tsx`** atua como compositor fino da rota `/notifications`, conectando `NotificationsPage` (`@/features/notifications`) ao `AuthAppShell`, `useUser`, `useAuthStore`, `useMarkChangelogSeen` e `useNavigate`.

## 2. Rotas e Parâmetros de URL

- **Nova rota autenticada:** `/notifications` (`AUTH_ROUTES.notifications`).
- **Título do documento (`DOCUMENT_TITLE_ROUTES`):** `Danfy Finance | Notificações`.
- **Vite dev/preview proxy:** `/notifications` não colide com nenhum endpoint backend (`/auth`, `/users`, `/accounts`, `/categories`, `/transactions`, `/fiscal-notes`), portanto o SPA fallback do Vite funciona nativamente sem necessidade de regra de proxy.
- **Query string em `/notifications`** (persistida e normalizada via `notificationsUrl.utils.ts`):
  - `tag`: `'all' | 'new' | 'improvement' | 'fix' | 'security'` (default `'all'`, omitido da URL quando `'all'`).
  - `q`: string de busca normalizada/trim (omitida quando vazia).
  - `release`: `string` opcional (ex.: `release=v0-3-0`) usado como deep link a partir do Popover/Popup para focar/rolar suavemente até o card da release correspondente.

## 3. Integração com Backend e Tratamento de Erros

### 3.1 Contrato HTTP (`src/features/auth/`)
- `User` (`src/features/auth/types/auth.types.ts`):
  - Adicionar `lastChangelogSeenAt?: string | null` (com tratamento defensivo para `undefined` em payloads legados hidratados do `sessionStorage`).
- Novo tipo `MarkChangelogSeenResponse`:
  ```ts
  export interface MarkChangelogSeenResponse {
    object: 'user.changelog_seen'
    lastChangelogSeenAt: string
  }
  ```
- Endpoint em `AUTH_API_ENDPOINTS`:
  - `markChangelogSeen: '/users/me/changelog-seen'`
- Mutação `useMarkChangelogSeen()` (`src/features/auth/api/mutations.ts`):
  - Executa `api.post<MarkChangelogSeenResponse>(AUTH_API_ENDPOINTS.markChangelogSeen)` **sem body**.
  - Valida o shape da resposta (`object === 'user.changelog_seen'` e `lastChangelogSeenAt` ISO válido via `parseMarkChangelogSeenResponse`).
  - Em sucesso, atualiza monotonicamente:
    1. `queryClient.setQueryData<User>(AUTH_QUERY_KEYS.user, ...)` preservando `max(prev.lastChangelogSeenAt, data.lastChangelogSeenAt)`;
    2. `useAuthStore.getState().updateUser({ lastChangelogSeenAt: nextSeenAt })`.

### 3.2 Mapa de Códigos de Erro (`src/shared/errors/`)
Todos os códigos retornados por `POST /users/me/changelog-seen` já existem em `src/shared/errors/apiErrorCodes.ts`:

| HTTP | `code` | Tratamento no Frontend | Superfície UX |
| ---: | --- | --- | --- |
| `401` | `UNAUTHORIZED` | Interceptor de `auth.api.ts` tenta refresh e encerra sessão se expirado | Redirecionamento padrão para `/sign-in` |
| `403` | `EMAIL_VERIFICATION_REQUIRED` | Guard preventivo (`status === 'ACTIVE'`) + interceptor global | Redirecionamento padrão para `/email-verification-pending` |
| `404` | `USER_NOT_FOUND` | Novo contexto `user.changelog.seen` em `resolveApiError.ts` | `ApiErrorAlert` na página/popover ou toast breve ao fechar popup |
| `5xx` / Rede | fallback | Novo contexto `user.changelog.seen` em `resolveApiError.ts` | `ApiErrorAlert` com botão *"Marcar tudo como lido"* para retry (ou `showApiErrorToast` no fechamento do popup) |

Copy de fallback em `resolveApiError.ts` (sem termos técnicos):
- Título: `"Não foi possível sincronizar suas notificações"`
- Descrição: `"Confira sua conexão e tente novamente em instantes."`

## 4. Modelo de Dados Estático e Catálogo Inicial

### 4.1 Tipos (`src/features/notifications/types/notifications.types.ts`)
```ts
export type ChangelogTag = 'new' | 'improvement' | 'fix' | 'security'
export type ChangelogAnnouncementMode = 'modal' | 'feed'
export type ChangelogCategoryFilter = 'all' | ChangelogTag

export type ChangelogMediaPreviewKind =
  | 'fiscal-notes-reader'
  | 'notifications-hub'
  | 'account-templates'

export interface ChangelogMedia {
  type: 'video' | 'gif' | 'image'
  src: string
  fallbackSrc?: string
  poster?: string
  alt: string
  caption?: string
  aspectRatio?: '16/9' | '4/3'
  /**
   * Identificador opcional de preview visual nativo (Danfy Dark) usado como
   * fallback elegante quando o asset de vídeo/GIF ainda não foi gravado
   * ou falhar ao carregar.
   */
  fallbackIllustration?: ChangelogMediaPreviewKind
}

export interface ChangelogCta {
  label: string
  route: string
}

export interface ChangelogHighlight {
  id: string
  tag: ChangelogTag
  title: string
  description: string
  bullets?: string[]
  media?: ChangelogMedia
  cta?: ChangelogCta
}

export interface ChangelogRelease {
  id: string
  version: string
  publishedAt: string // ISO 8601 UTC (ex.: '2026-12-02T15:00:00.000Z')
  announcementMode: ChangelogAnnouncementMode
  headline: string
  summary: string
  highlights: ChangelogHighlight[]
}
```

### 4.2 Catálogo Inicial (`src/features/notifications/data/changelog.entries.ts`)
1. **`v0.3.0`** (`announcementMode: 'modal'`, `publishedAt: '2026-12-02T15:00:00.000Z'` — ajustado para instante UTC <= momento real da publicação):
   - **Destaque 1 (`new`):** *Leitor de Notas Fiscais (NFC-e) e Lista de Compras* — escanear QR Code pela câmera, importar foto ou colar chave/URL da nota e transformar os itens em despesa com lista detalhada; CTA `"Explorar Notas Fiscais"` → `/fiscal-notes`; slot de vídeo `/changelog/v0-3-0/fiscal-notes-reader.webm` (+ `.mp4` + poster `.webp` + `fallbackIllustration: 'fiscal-notes-reader'`).
   - **Destaque 2 (`new`):** *Central de Notificações e Novidades* — acompanhar atualizações do Danfy no sininho ou na página dedicada, sincronizado em todos os dispositivos; CTA `"Abrir Notificações"` → `/notifications`; slot de vídeo `/changelog/v0-3-0/notifications-hub.webm` (+ `.mp4` + poster `.webp` + `fallbackIllustration: 'notifications-hub'`).
   - **Destaque 3 (`improvement`):** *Contas padronizadas com templates visuais e navegação mais fluida* — identidade visual consolidada nas contas, tabelas com rolagem otimizada e filtros mais ágeis no mobile; CTA `"Ver minhas contas"` → `/accounts`; slot de vídeo `/changelog/v0-3-0/account-templates.webm` (+ `.mp4` + poster `.webp` + `fallbackIllustration: 'account-templates'`).
2. **`v0.2.0`** (`announcementMode: 'feed'`, `publishedAt: '2026-11-26T15:00:00.000Z'`):
   - Formato editorial enxuto (texto + slot opcional de imagem): Templates visuais de bancos/carteiras e resumo por período em Contas; Galeria de comprovantes em Transações e transferências entre contas; Refinamento visual Danfy Dark e acessibilidade.
3. **`v0.1.0`** (`announcementMode: 'feed'`, `publishedAt: '2026-11-01T15:00:00.000Z'`):
   - Formato editorial enxuto (texto): Lançamento inicial do Danfy Finance com Painel, Contas, Categorias personalizadas (arquivamento e mesclagem), Transações e Autenticação com Google e gestão de sessões.

### 4.3 Pipeline de Assets de Vídeo / GIF (`public/changelog/`)
- Diretório dedicado `public/changelog/v0-3-0/` com `README.md` contendo o comando `ffmpeg` padrão para converter qualquer gravação de tela (`.mov` / `.mp4`) em:
  - `<slug>.webm` (VP9, 1280px largura, sem áudio, ~200–400 KB),
  - `<slug>.mp4` (H.264 `yuv420p` `+faststart` para Safari/iOS),
  - `<slug>-poster.webp` (primeiro frame para carregamento imediato e `prefers-reduced-motion`).
- Enquanto o arquivo não estiver presente em `public/changelog/v0-3-0/`, `ChangelogMediaPreview` detecta o `onError` e exibe automaticamente um card ilustrativo estilizado no tema Danfy Dark (sem ícone quebrado), trocando automaticamente para o vídeo assim que o arquivo for colocado na pasta!

## 5. Composição de Componentes (Atomic Design)

Estrutura em `src/features/notifications/`:

```text
src/features/notifications/
├── AGENTS.md
├── index.ts
├── constants/
│   └── notifications.constants.ts
├── data/
│   └── changelog.entries.ts
├── types/
│   └── notifications.types.ts
├── utils/
│   ├── changelog.utils.ts
│   ├── changelog.utils.test.ts
│   ├── notificationsUrl.utils.ts
│   └── notificationsUrl.utils.test.ts
├── hooks/
│   ├── useReducedMotion.ts
│   └── useWhatsNewModalController.ts
└── components/
    ├── atoms/
    │   ├── ChangelogIllustrationFallback.tsx
    │   ├── ChangelogTagBadge.tsx
    │   └── UnreadIndicator.tsx
    ├── molecules/
    │   ├── ChangelogMediaPreview.tsx
    │   ├── ChangelogMediaPreview.test.tsx
    │   ├── NotificationSummaryItem.tsx
    │   └── ChangelogHighlightCard.tsx
    ├── organisms/
    │   ├── NotificationsBellPopover.tsx
    │   ├── NotificationsBellPopover.test.tsx
    │   ├── WhatsNewModal.tsx
    │   ├── WhatsNewModal.test.tsx
    │   └── ChangelogReleaseCard.tsx
    └── pages/
        ├── NotificationsPage.tsx
        └── NotificationsPage.test.tsx
```

### Detalhamento das Superfícies UI (Danfy Dark + Material 3)

1. **`ChangelogTagBadge` (Atom):**
   - Mapeamento semântico de cores + ícone + texto (nunca cor isolada):
     - `new`: `bg-primary/15 text-primary border-primary/30` + `Sparkles` + `"Novidade"`
     - `improvement`: `bg-state-info/15 text-state-info border-state-info/30` + `ArrowUpRight` + `"Melhoria"`
     - `fix`: `bg-state-income/15 text-state-income border-state-income/30` + `CheckCircle2` + `"Correção"`
     - `security`: `bg-state-warning/15 text-state-warning border-state-warning/30` + `ShieldCheck` + `"Segurança"`
2. **`UnreadIndicator` (Atom):**
   - Variantes `dot` (sidebar recolhida / mobile tab `Mais`), `count` (`1`..`9+`, usando `.numeric`), e `pill` (`"Novo"` nos cards).
3. **`ChangelogMediaPreview` (Molecule):**
   - Usa `AspectRatio` (`16/9`), `IntersectionObserver` para dar `play()` apenas quando visível e `pause()` fora da viewport.
   - Respeita `useReducedMotion()`: se ativo, não faz autoplay e exibe botão acessível de reproduzir/pausar no canto inferior direito (`bg-background/85 backdrop-blur-sm border-border`).
   - Se o asset retornar erro (`onError`), troca suavemente para `ChangelogIllustrationFallback` (micro-preview visual estilizado com tokens Danfy Dark da feature correspondente).
4. **`NotificationsBellPopover` (Organism — Sidebar Desktop):**
   - Usa primitivo `Popover` (`@/shared/components/ui/popover`) com `side="right"` e `align="end"` (ou `sideOffset={12}`) para abrir limpo ao lado da sidebar tanto expandida quanto recolhida!
   - Botão disparador segue a mesma linguagem visual dos itens da sidebar (`Bell` + `"Notificações"` + badge de não lidas quando expandida; ícone centralizado + dot sobreposto quando recolhida; destaque ativo quando `activeSection === 'notifications'`).
   - Conteúdo do Popover (`w-92 max-w-[calc(100vw-2rem)] bg-card border-border`):
     - Cabeçalho: `"Notificações"` + contagem de não lidas + botão ghost compacto `"Marcar tudo como lido"` (quando `unreadCount > 0`).
     - Alerta inline (`ApiErrorAlert`) se a mutação falhar.
     - Lista com até 4 itens recentes (`NotificationSummaryItem`, mostrando destaques/releases com selo `"Novo"` quando `publishedAt > cutoff`, título, resumo em 1–2 linhas e data formatada).
     - Rodapé com botão full-width `"Ver todas as notificações"` → fecha popover e navega para `/notifications`.
5. **`WhatsNewModal` (Organism — Popup de Release):**
   - Usa `useIsMobile()` (`@/shared/hooks/use-mobile`) para renderizar:
     - **Desktop:** `Dialog` (`max-w-2xl`, superfície `bg-card border-border`)
     - **Mobile:** `Drawer` (`rounded-t-3xl bg-card border-border`, `max-h-[90vh] overflow-y-auto`)
   - Cabeçalho com pill da versão (`v0.3.0 • Novidade`), título da release (`headline`) e resumo curto.
   - Quando `release.highlights.length > 1`, usa `Carousel` (`@/shared/components/ui/carousel`) com:
     - área de mídia (`ChangelogMediaPreview`), tag, título, descrição e bullets do destaque;
     - barra de progresso/indicadores (`1 de 3`, pontos clicáveis);
     - rodapé com botão secundário `"Ver todas"` (`/notifications`), navegação `"Anterior"` / `"Próximo"` e ação final `"Concluir"` (além de botão CTA contextual do slide atual, ex.: `"Explorar Notas Fiscais"`).
   - Quando o modal fecha por qualquer caminho, invoca `onDismissAndMarkSeen(release.id)`.
6. **`NotificationsPage` (Page — `/notifications`):**
   - Cabeçalho limpo com título `"Notificações"`, subtítulo, e ação à direita:
     - Quando `unreadCount > 0` ou erro na sincronização automática: botão `"Marcar tudo como lido"` (com spinner quando `isMarkingSeen`).
     - Quando `unreadCount === 0` e sem erro: badge discreto `"Tudo em dia"` com ícone `CheckCheck`.
   - Barra de filtros:
     - Pills de categoria (`Todas`, `Novidades`, `Melhorias`, `Correções`) + `ExpandableSearch` para busca rápida por título/descrição/versão.
     - Sincronizado com query string (`?tag=...&q=...`).
   - `ApiErrorAlert` inline caso a sincronização de leitura falhe, mantendo o botão *"Marcar tudo como lido"* para retry.
   - Timeline vertical de `ChangelogReleaseCard`:
     - Releases com `announcementMode === 'modal'` (como `v0.3.0`) usam layout de destaque (card com cabeçalho de versão + grid/stack de `ChangelogHighlightCard` com mídia 16:9, bullets e CTA).
     - Releases anteriores (`v0.2.0`, `v0.1.0`) usam layout editorial compacto e limpo (versão, data, resumo e lista de melhorias com imagem opcional).
     - Se `release` estiver na query string (`?release=v0-3-0`), o card correspondente recebe foco/highlight sutil (`ring-2 ring-primary/40`) e `scrollIntoView`.

## 6. Donos de Estado

| Estado | Dono | Persistência / Escopo |
| --- | --- | --- |
| `user.lastChangelogSeenAt`, `user.createdAt`, `user.status` | TanStack Query (`AUTH_QUERY_KEYS.user`) + `useAuthStore` | Sessão HTTP (`GET /users/me`) + sync imediato em `POST /users/me/changelog-seen` |
| `markChangelogSeen` pending/error | `useMarkChangelogSeen()` (TanStack Query mutation) | Memória da mutação ativa |
| Dispensa do popup na sessão (fallback contra loop em erro de rede) | `sessionStorage` chaveado por `notifications:modal-dismissed:<userId>:<releaseId>` + state React | Sessão da aba (limpo automaticamente em `logout()`) |
| `initialCutoffMs` na página `/notifications` | `useState` local em `NotificationsPage` | Ciclo de vida da visita atual à página |
| Filtros (`tag`, `q`, `release`) em `/notifications` | URL query string (`useSearchParams`) | Compartilhável e preservado no histórico |
| Abertura do Popover na sidebar | `useState` local em `NotificationsBellPopover` | Efêmero |

## 7. Estratégia de Testes (Vitest + Testing Library)

1. **`changelog.utils.test.ts`:**
   - `resolveChangelogCutoffMs` com `lastChangelogSeenAt: null`, `lastChangelogSeenAt < createdAt`, `lastChangelogSeenAt > createdAt`, strings inválidas.
   - `getUnreadReleases` e `getPendingModalRelease` (usuário novo, recorrente, apenas `'feed'`, múltiplas `'modal'` acumuladas).
   - **Teste de integridade do catálogo `CHANGELOG_RELEASES`:** valida ISO UTC válido, nenhuma data futura (`Date.parse(publishedAt) <= Date.now()`), ordenação decrescente, IDs/versões únicos e pelo menos 1 highlight por release.
2. **`notificationsUrl.utils.test.ts`:**
   - Parse seguro de `tag`, `q`, `release` com fallback seguro para valores inválidos e serialização limpa.
3. **`markChangelogSeen` mutation test (`src/features/auth/api/markChangelogSeenMutation.test.tsx`):**
   - Chama `POST /users/me/changelog-seen` sem body; atualiza `AUTH_QUERY_KEYS.user` e `useAuthStore` monotonicamente; rejeita payload inválido sem corromper cache.
4. **Testes de componente e integração:**
   - `ChangelogMediaPreview.test.tsx`: fallback visual em erro de mídia, comportamento com `prefers-reduced-motion: reduce` e toggle play/pause.
   - `NotificationsBellPopover.test.tsx`: exibe badge, abre resumo sem auto-marcar, dispara `"Marcar tudo como lido"`, navega em `"Ver todas"` e exibe `ApiErrorAlert` em erro.
   - `WhatsNewModal.test.tsx`: renderiza carrossel da `v0.3.0`, navega slides, dispara callback ao fechar/clicar CTA e não reabre após dispensa.
   - `NotificationsPage.test.tsx`: congela `initialCutoff` (mantém selo `"Novo"`), auto-marca ao abrir, permite retry via `"Marcar tudo como lido"` em erro, filtra por tag/busca via URL e exibe empty state com `"Limpar filtros"`.
   - Atualização de `AuthAppShell.test.tsx`: verifica sininho + badge na sidebar desktop, dot no botão `Mais` mobile, item Notificações no `Sheet` e guarda de popup (não abre para `PENDING_EMAIL_VERIFICATION` nem em `/notifications`).

## 8. Impacto Documental

- Criar documentação modular viva em `docs/notifications/`:
  - `README.md`, `concepts/changelog-and-read-state.md`, `flows/notifications-and-release-popup.md`, `components/notifications-ui.md`, `reference/catalog-and-media.md`, e `decisions/`.
- Criar `src/features/notifications/AGENTS.md`.
- Atualizar `docs/auth/README.md`, `docs/auth/reference/api-and-routes.md`, `src/features/auth/AGENTS.md`.
- Atualizar `docs/architecture/module-boundaries.md` (incluindo a nova fronteira acíclica `notifications`) e `docs/README.md`.
- Adicionar `public/changelog/README.md` com guia curto de gravação e conversão `ffmpeg` para vídeos/GIFs em loop.
