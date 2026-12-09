# Assets de Mídia do Changelog (`public/changelog/`)

Os arquivos desta pasta são servidos diretamente em `/changelog/<versao>/<arquivo>` sem aumentar o bundle JavaScript inicial.

## Como funciona hoje

Os destaques ricos (`v0.4.0` em destaque e `v0.3.0` no histórico) em `src/features/notifications/data/changelog.entries.ts` usam `media.type: 'carousel'` com ilustrações interativas nativas no tema Danfy Dark (2 a 4 etapas de fluxo por destaque, renderizadas pelas cenas `<Grupo>ChangelogScene`), dispensando vídeos pesados.

Se em futuras versões você quiser usar capturas de tela ou imagens estáticas (`.webp` ou `.png`), basta:
1. Salvar o arquivo em `public/changelog/<versao>/<slug>.webp` (ex.: `public/changelog/v0-5-0/novo-fluxo.webp`);
2. Informar `src: '/changelog/<versao>/<slug>.webp'` no slide do carrossel (`slides[].src`) ou em `media` com `type: 'image'`.

Caso a imagem não esteja disponível ou falhe ao carregar, o componente `ChangelogMediaPreview` exibe automaticamente a ilustração definida em `illustration` / `fallbackIllustration` sem ícone quebrado.
