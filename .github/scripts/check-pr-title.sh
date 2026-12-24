#!/usr/bin/env bash
# Valida o titulo da PR (Conventional Commits) e o tipo contra os arquivos alterados.
#
# O titulo da PR vira o commit do squash em develop; o Release Please le esse tipo
# para calcular a versao do produto (ver docs/platform/standards/commits-and-versioning.md).
#
# Uso: PR_TITLE='<titulo>' check-pr-title.sh [arquivo-com-lista-de-arquivos]
#   Sem argumento, ou com `-`, a lista (um caminho por linha) vem da entrada padrao.
# Saida: 0 = titulo aceito (com possiveis avisos); 1 = titulo reprovado.
#
# Nada vindo do titulo ou dos nomes de arquivo e impresso sem passar por `clean`,
# e as anotacoes `::error::`/`::warning::` usam apenas texto fixo ou valores ja validados.
set -euo pipefail

TYPES=(feat fix perf revert refactor docs test build ci chore style)

# Tipos que geram versao quando a PR altera arquivo do produto.
VERSIONING_TYPES=(feat fix perf)

# Escopos que nomeiam trabalho fora do produto: invalidos em feat/fix/perf.
NON_PRODUCT_SCOPES=(ci cd actions docs specs agents skills review test tests release repository)

# Arquivos que nao sao produto (glob do bash, onde `*` tambem atravessa `/`).
# Todo o resto e produto: na duvida, o arquivo conta como produto.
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

SCOPE_RE='^[a-z0-9][a-z0-9-]*(, ?[a-z0-9][a-z0-9-]*|/[a-z0-9][a-z0-9-]*)*$'
TITLE_RE='^([a-z]+)(\(([^()]*)\))?(!)?: (.*)$'

errors=0

# Neutraliza controle e `::` para o texto nao virar comando de workflow nem multiplas linhas.
clean() {
  local s=${1//[[:cntrl:]]/ }
  s=${s//::/: :}
  printf '%.200s' "$s"
}

in_list() {
  local needle=$1 item
  shift
  for item in "$@"; do [[ $item == "$needle" ]] && return 0; done
  return 1
}

fail() {
  printf '::error title=PR title::%s\n' "$1"
  errors=1
}

warn() {
  printf '::warning title=PR title::%s\n' "$1"
}

note() {
  printf '%s\n' "$1"
}

is_product() {
  local path=$1 pattern
  for pattern in "${NON_PRODUCT_PATHS[@]}"; do
    # shellcheck disable=SC2053 # o padrao sem aspas e glob de proposito
    [[ $path == $pattern ]] && return 1
  done
  return 0
}

# Tipo sugerido para um escopo de trabalho fora do produto.
suggest_for_scope() {
  case $1 in
    ci | cd | actions) printf 'ci' ;;
    test | tests) printf 'test' ;;
    release) printf 'chore' ;;
    *) printf 'docs' ;;
  esac
}

title=${PR_TITLE-}
note "Título recebido: $(clean "$title")"

if [[ $title =~ [[:cntrl:]] ]]; then
  fail "O título contém caracteres de controle (quebra de linha, tab). Use uma única linha de texto."
  exit 1
fi

if [[ ! $title =~ $TITLE_RE ]]; then
  fail "Título fora do padrão. Use '<tipo>(<escopo opcional>): <descrição>', por exemplo 'fix(auth): corrige renovacao de sessao'. Tipos: ${TYPES[*]}."
  exit 1
fi

type=${BASH_REMATCH[1]}
has_scope=${BASH_REMATCH[2]}
scope=${BASH_REMATCH[3]}
bang=${BASH_REMATCH[4]}
description=${BASH_REMATCH[5]}

if ! in_list "$type" "${TYPES[@]}"; then
  fail "Tipo inválido. Use um destes: ${TYPES[*]}."
  exit 1
fi

scope_ok=false
if [[ -n $has_scope ]]; then
  if [[ $scope =~ $SCOPE_RE ]]; then
    scope_ok=true
  else
    fail "Escopo inválido. Use letras minúsculas, números e hífen, separados por vírgula ou barra, por exemplo '$type(auth,budgets)'."
  fi
fi

if [[ -z ${description//[[:space:]]/} || $description =~ ^[[:space:]] ]]; then
  fail "A descrição não pode ser vazia nem começar com espaço."
elif [[ $description == *. ]]; then
  fail "A descrição não pode terminar com ponto final."
fi

# Lista de arquivos alterados: arquivo informado, ou entrada padrao.
files=()
source_file=${1:--}
if [[ $source_file == - ]]; then
  mapfile -t files
else
  mapfile -t files <"$source_file"
fi

total=0
product=0
for path in "${files[@]}"; do
  [[ -n $path ]] || continue
  total=$((total + 1))
  if is_product "$path"; then product=$((product + 1)); fi
done
note "Arquivos alterados: $total (do produto: $product)"

if in_list "$type" "${VERSIONING_TYPES[@]}"; then
  # Regra b: feat/fix/perf criam versao, entao exigem arquivo do produto.
  if ((product == 0)); then
    fail "'$type' gera versão do produto, mas nenhum arquivo do produto foi alterado (só docs, CI, agentes, testes ou configuração). Use 'ci', 'docs', 'test' ou 'chore'."
  fi

  # Regra c: escopo que nomeia trabalho fora do produto.
  if [[ $scope_ok == true ]]; then
    IFS=',/' read -r -a scope_parts <<<"$scope"
    for part in "${scope_parts[@]}"; do
      part=${part// /}
      if in_list "$part" "${NON_PRODUCT_SCOPES[@]}"; then
        suggestion=$(suggest_for_scope "$part")
        fail "O escopo '$part' indica trabalho fora do produto e não combina com '$type', que gera versão. Use o tipo '$suggestion' ou outro sem versão; se a mudança altera o produto, escolha o escopo do módulo afetado."
      fi
    done
  fi
elif [[ $type == docs || $type == test || $type == ci || $type == style ]]; then
  # Regra d: tipo sem versao em PR que altera o produto.
  if ((product > 0)); then
    msg="'$type' não gera versão por si só, mas esta PR altera arquivos do produto: a mudança só chega à produção com a próxima release. Se ela corrige ou adiciona algo para quem usa o produto, use 'fix' ou 'feat'."
    if [[ $type == style ]]; then
      msg+=" 'style' é formatação de código, não layout visual: ajuste de layout, cor ou texto da tela é 'fix'."
    fi
    warn "$msg"
  fi
fi

# Regra e: mudanca incompativel.
if [[ -n $bang ]]; then
  warn "'!' indica mudança incompatível para quem usa o produto e exige confirmação explícita do usuário antes do merge."
fi

if ((errors != 0)); then
  exit 1
fi

if [[ -n $bang ]]; then
  effect="minor (enquanto a versão for 0.x, '!' conta como minor; major só por decisão do usuário)"
else
  case $type in
    feat) effect="minor" ;;
    fix | perf | revert) effect="patch" ;;
    *) effect="nenhuma versão" ;;
  esac
fi
note "Título aceito. Efeito na versão ao promover para main: $effect"
