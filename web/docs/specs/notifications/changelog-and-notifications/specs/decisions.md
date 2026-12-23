---
area: notifications
feature: changelog-and-notifications
type: spec-decisions
status: current
last_reviewed: 2026-12-02
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisions — Central de Notificações, Novidades (Changelog) e Popup de Release

## DEC-001 — Rota `/notifications` separada de `/settings/notifications` e módulo dedicado `src/features/notifications/`

Status: accepted

Problem:
O produto precisava lançar a página de novidades conectada ao changelog do backend e, ao mesmo tempo, preparar a superfície para evoluir como central de notificações do Danfy sem colidir com `/settings/notifications` (que guarda preferências de alerta) nem ampliar a dívida técnica `DT-02` (sobrecarga de responsabilidades em `src/features/auth/`).

Decision:
Criar o módulo acíclico `src/features/notifications/` e a rota `/notifications` para a **Central de Notificações** (hoje alimentada pelo catálogo estático de releases/novidades, extensível para alertas futuros da conta), mantendo `/settings/notifications` exclusivamente para preferências de notificação.

Consequences:
Fronteira limpa e acíclica (`app -> auth -> notifications -> shared`), fácil evolução futura para alertas financeiros/segurança e zero confusão entre caixa de entrada e preferências.

---

## DEC-002 — Desktop com Popover rápido na sidebar + link para `/notifications` e Mobile integrado ao menu `Mais`

Status: accepted

Problem:
Abrir uma página inteira apenas para conferir se há uma novidade rápida interrompe o fluxo financeiro no desktop, enquanto adicionar um sexto botão na bottom bar mobile quebraria a ergonomia de 5 slots com `MobileQuickActions` central.

Decision:
No desktop, o botão **Notificações** na sidebar abre `NotificationsBellPopover` com resumo das entradas recentes, botão *"Marcar tudo como lido"* e link *"Ver todas as notificações"* (`/notifications`). No mobile, o botão **Mais** recebe um dot indicador de não lidas e o topo do `Sheet` **Mais** exibe o item **Notificações** com contador levando diretamente a `/notifications`.

Consequences:
Leitura rápida sem sair do contexto atual no desktop e preservação intacta da barra inferior mobile.

---

## DEC-003 — Estratégia híbrida de marcação de leitura (Popover manual + Página automática com retry manual + Popup ao fechar)

Status: accepted

Problem:
Marcar como lido ao apenas abrir o Popover poderia sumir com os avisos antes de o usuário clicar ou ler com calma; por outro lado, exigir sempre clique manual na página completa gera atrito desnecessário quando o usuário já abriu `/notifications` para ler.

Decision:
Adotar comportamento híbrido alinhado às expectativas do usuário:
- **Popover:** abrir o resumo não marca automaticamente; oferece botão explícito *"Marcar tudo como lido"*.
- **Página `/notifications`:** congela `initialCutoffMs` ao montar (mantendo os selos `"Novo"` visíveis durante a leitura), dispara `POST /users/me/changelog-seen` automaticamente uma vez e mantém o botão *"Marcar tudo como lido"* disponível (inclusive como retry imediato se a chamada automática falhar).
- **Popup automático (`WhatsNewModal`):** marca como lido ao fechar/confirmar/clicar em CTA, com guarda em `sessionStorage` para evitar loop de reabertura caso a rede falhe.

Consequences:
Equilíbrio entre conveniência, controle explícito e resiliência contra falhas de rede.

---

## DEC-004 — Controle seletivo de popup via `announcementMode: 'modal' | 'feed'`

Status: accepted

Problem:
Nem toda atualização justifica interromper o usuário com um modal ao abrir o aplicativo; apenas releases relevantes (como a `v0.3.0`) devem pedir popup automático.

Decision:
Declarar explicitamente `announcementMode: 'modal' | 'feed'` em cada `ChangelogRelease` do catálogo estático. Apenas releases não lidas com `'modal'` elegem o popup automático; releases `'feed'` (incluindo versões passadas `v0.2.0` e `v0.1.0`) alimentam apenas o badge, o Popover e a timeline de `/notifications`.

Consequences:
Evita fadiga de popups, impede que releases históricas disparem modais indevidos e permite decidir por release se há destaque modal ou apenas entrada no feed.

---

## DEC-005 — Vídeo curto em loop (`.webm` / `.mp4` + `poster`) como padrão para "GIFs", com fallback visual Danfy Dark

Status: accepted

Problem:
Arquivos `.gif` em alta resolução pesam vários megabytes, perdem nitidez em interfaces dark mode e não oferecem pausa nativa para acessibilidade (`prefers-reduced-motion`). Além disso, os vídeos finais da `v0.3.0` podem ser gravados incrementalmente após a implementação da interface.

Decision:
Padronizar `ChangelogMediaPreview` para aceitar vídeo curto em loop (`.webm` + fallback `.mp4` + `poster` `.webp`), além de `.gif` e imagens estáticas, com reprodução sob demanda via `IntersectionObserver`, respeito a `prefers-reduced-motion: reduce` e um fallback ilustrativo estilizado no tema Danfy Dark (`ChangelogIllustrationFallback`) caso o arquivo de mídia ainda não exista ou falhe ao carregar.

Consequences:
Performance 10–20x superior a GIF tradicional, conformidade WCAG 2.2, zero layout shift e UI já pronta e apresentável mesmo antes de gravar todos os clipes finais em `public/changelog/v0-3-0/`.
