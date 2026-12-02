import type { ChangelogRelease } from '../types/notifications.types'

/**
 * Catálogo estático de novidades do Danfy Finance, ordenado da release mais
 * recente para a mais antiga.
 *
 * Regras do contrato com o backend (`POST /users/me/changelog-seen`):
 * - Declare `publishedAt` sempre em ISO 8601 UTC (`...Z`), igual ou anterior ao
 *   instante real de publicação (nunca datas futuras).
 * - Use `announcementMode: 'modal'` apenas em releases que pedem destaque
 *   automático ao abrir o app; use `'feed'` para histórico e atualizações menores.
 */
export const CHANGELOG_RELEASES: readonly ChangelogRelease[] = [
  {
    id: 'v0-3-0',
    version: '0.3.0',
    publishedAt: '2026-12-02T15:00:00.000Z',
    announcementMode: 'modal',
    headline: 'Leitor de Notas Fiscais (NFC-e) e Central de Notificações',
    summary:
      'Agora você pode transformar o QR Code das suas compras em despesas com lista de itens detalhada e acompanhar todas as novidades do Danfy em um só lugar.',
    highlights: [
      {
        id: 'v0-3-0-fiscal-notes-reader',
        tag: 'new',
        title: 'Leitor de NFC-e e lista de compras automática',
        description:
          'Aponte a câmera para o QR Code da nota fiscal, envie uma foto ou cole a chave de acesso para importar automaticamente o estabelecimento, o valor e cada item da compra direto em uma despesa.',
        bullets: [
          'Leitura rápida pela câmera do celular, imagem da galeria ou chave de 44 dígitos',
          'Página dedicada em Notas fiscais com filtros, resumo de gastos e lista completa de itens',
          'Vínculo direto com a despesa correspondente para consultar sua compra quando precisar',
        ],
        media: {
          type: 'carousel',
          alt: 'Fluxo do leitor de NFC-e no Danfy: captura, revisão da despesa e lista de compras',
          slides: [
            {
              id: 'fiscal-notes-step-1',
              title: '1. Capture a nota como preferir',
              caption: 'Câmera ao vivo, foto da galeria ou chave de 44 dígitos',
              alt: 'Etapa 1: escolha entre câmera, foto da galeria ou chave de acesso para ler a NFC-e',
              illustration: 'fiscal-notes-capture',
            },
            {
              id: 'fiscal-notes-step-2',
              title: '2. Confira os dados e importe na conta certa',
              caption: 'Estabelecimento, valor total e itens preenchidos automaticamente',
              alt: 'Etapa 2: prévia da nota com estabelecimento, valor total, conta e categoria prontos para importar',
              illustration: 'fiscal-notes-review',
            },
            {
              id: 'fiscal-notes-step-3',
              title: '3. Consulte a lista de compras sempre que precisar',
              caption: 'Cada despesa fica vinculada 1:1 aos itens em Notas fiscais',
              alt: 'Etapa 3: lista de compras detalhada com itens, quantidades e valores vinculada à despesa',
              illustration: 'fiscal-notes-shopping-list',
            },
          ],
        },
        cta: {
          label: 'Explorar Notas fiscais',
          route: '/fiscal-notes',
        },
      },
      {
        id: 'v0-3-0-notifications-hub',
        tag: 'new',
        title: 'Central de Notificações sincronizada entre dispositivos',
        description:
          'Acompanhe atualizações importantes pelo sininho no menu lateral ou na nova página de Notificações. O que você já leu fica sincronizado automaticamente em qualquer navegador ou celular.',
        bullets: [
          'Resumo rápido no menu lateral sem sair da tela em que você está',
          'Histórico completo com filtros por categoria e busca em /notifications',
          'Destaques visuais apenas nas versões grandes, sem interromper sua rotina',
        ],
        media: {
          type: 'carousel',
          alt: 'Fluxo da Central de Notificações: sininho lateral, histórico com filtros e sincronização entre dispositivos',
          slides: [
            {
              id: 'notifications-step-1',
              title: '1. Veja novidades sem sair da tela',
              caption: 'Abra o resumo pelo sininho no menu lateral',
              alt: 'Etapa 1: menu lateral com indicador de não lidas abrindo o resumo rápido de notificações',
              illustration: 'notifications-bell-popover',
            },
            {
              id: 'notifications-step-2',
              title: '2. Filtre e consulte o histórico completo',
              caption: 'Busque por versão ou filtre por categoria em /notifications',
              alt: 'Etapa 2: página de notificações com filtros por categoria, busca e histórico de versões',
              illustration: 'notifications-timeline',
            },
            {
              id: 'notifications-step-3',
              title: '3. Leitura sincronizada em todos os aparelhos',
              caption: 'Leu no computador? O selo já some no celular também',
              alt: 'Etapa 3: status de leitura sincronizado automaticamente entre desktop e celular',
              illustration: 'notifications-sync',
            },
          ],
        },
        cta: {
          label: 'Ver Central de Notificações',
          route: '/notifications',
        },
      },
      {
        id: 'v0-3-0-accounts-navigation-polish',
        tag: 'improvement',
        title: 'Contas padronizadas e navegação ainda mais fluida',
        description:
          'Consolidamos os templates visuais de instituições financeiras em todas as contas e refinamos tabelas, seletores e paginação para deixar o uso diário mais ágil no desktop e no celular.',
        bullets: [
          'Identidade visual consistente em todas as carteiras e bancos cadastrados',
          'Tabelas com cabeçalho fixo, rolagem previsível e paginação padronizada',
          'Melhor resposta em seletores e carrossel de indicadores no mobile',
        ],
        media: {
          type: 'carousel',
          alt: 'Fluxo de contas padronizadas: escolha de template visual, resumo por período e tabelas fluidas',
          slides: [
            {
              id: 'accounts-step-1',
              title: '1. Escolha templates visuais prontos',
              caption: 'Bancos digitais, conta corrente, carteira ou reserva',
              alt: 'Etapa 1: catálogo de templates visuais para identificar rapidamente cada conta',
              illustration: 'account-templates-catalog',
            },
            {
              id: 'accounts-step-2',
              title: '2. Acompanhe saldo e resumo do período',
              caption: 'Entradas, saídas e evolução clara em cada cartão',
              alt: 'Etapa 2: cartões de contas com saldo atual, entradas e saídas do período',
              illustration: 'account-templates-overview',
            },
            {
              id: 'accounts-step-3',
              title: '3. Tabelas e paginação mais previsíveis',
              caption: 'Leitura confortável de valores e navegação rápida',
              alt: 'Etapa 3: tabela de lançamentos com alinhamento numérico e paginação limpa',
              illustration: 'account-templates-tables',
            },
          ],
        },
        cta: {
          label: 'Abrir minhas contas',
          route: '/accounts',
        },
      },
    ],
  },
  {
    id: 'v0-2-0',
    version: '0.2.0',
    publishedAt: '2026-11-26T15:00:00.000Z',
    announcementMode: 'feed',
    headline: 'Templates visuais de contas, comprovantes e novo Danfy Dark',
    summary:
      'Personalize suas contas com identidade dos principais bancos, anexe comprovantes às transações e navegue com a nova base visual Danfy Dark.',
    highlights: [
      {
        id: 'v0-2-0-account-templates',
        tag: 'new',
        title: 'Catálogo visual de contas e resumo por período',
        description:
          'Escolha entre instituições conhecidas ou monte uma identidade personalizada com cor e ícone. Agora cada conta também exibe o resumo detalhado por período.',
        cta: {
          label: 'Ver contas',
          route: '/accounts',
        },
      },
      {
        id: 'v0-2-0-attachments-transfers',
        tag: 'new',
        title: 'Comprovantes em transações e transferências entre contas',
        description:
          'Anexe até 3 comprovantes (PNG, JPEG ou WebP) em receitas e despesas, reorganize a ordem e registre transferências ou ajustes de saldo com clareza.',
        cta: {
          label: 'Ir para transações',
          route: '/transactions',
        },
      },
      {
        id: 'v0-2-0-design-system',
        tag: 'improvement',
        title: 'Visual Danfy Dark refinado e mais acessível',
        description:
          'Atualizamos menus, diálogos, gavetas e contrastes para leitura confortável de números, navegação por teclado e melhor ergonomia em telas pequenas.',
      },
    ],
  },
  {
    id: 'v0-1-0',
    version: '0.1.0',
    publishedAt: '2026-11-01T15:00:00.000Z',
    announcementMode: 'feed',
    headline: 'Lançamento do Danfy Finance',
    summary:
      'A base completa para organizar suas finanças pessoais com clareza, rapidez e segurança.',
    highlights: [
      {
        id: 'v0-1-0-core-finance',
        tag: 'new',
        title: 'Painel financeiro, contas, categorias e transações',
        description:
          'Controle receitas e despesas por período, organize categorias personalizadas com arquivamento e mesclagem segura e acompanhe seu saldo em tempo real.',
      },
      {
        id: 'v0-1-0-security-auth',
        tag: 'security',
        title: 'Acesso com Google, verificação de email e sessões ativas',
        description:
          'Gerencie métodos de entrada, visualize dispositivos conectados e encerre sessões remotamente direto nas configurações de segurança.',
      },
    ],
  },
] as const
