# shellcheck shell=bash
# Lista compartilhada por check-pr-title.sh e detect-deploy.sh; deve ser lida com `source`.
# Nao tem efeito sozinha.

# Arquivos que nao sao produto (glob do bash, onde `*` tambem atravessa `/`).
# Todo o resto e produto: na duvida, o arquivo conta como produto.
# shellcheck disable=SC2034 # usada por quem carrega este arquivo
NON_PRODUCT_PATHS=(
  '*.md'
  'docs/*'
  '.github/*'
  '.agents/*'
  '.claude/*'
  'api/.agents/*'
  'api/.claude/*'
  'web/docs/*'
  'web/.agents/*'
  'web/.claude/*'
  'web/.mcp.json'
  'web/.env.example'
  '.trivyignore'
  '.env.exemple'
  'docker-compose*.yml'
  '.gitignore'
  '.editorconfig'
  'LICENSE'
  'CHANGELOG.md'
  'release-please-config.json'
  '.release-please-manifest.json'
  'api/test/*'
  'sefaz-relay/test/*'
  'web/src/tests/*'
  '*.spec.ts'
  '*.spec.tsx'
  '*.test.ts'
  '*.test.tsx'
  '*.e2e-spec.ts'
  '*.integration-spec.ts'
  'scripts/*'
)
