#!/usr/bin/env bash
# Decide quais sistemas publicar numa release: cada um so e publicado se mudou desde o
# PROPRIO ultimo deploy bem-sucedido, nao desde a release anterior.
#
# Entrada (variaveis de ambiente):
#   RELEASE_TAG          tag da release (vX.Y.Z); o checkout precisa ter historico e tags completos
#   REPOSITORY           owner/repo, para consultar os deployments da API do GitHub
#   GH_TOKEN             token do `gh` (permissao `deployments: read`)
#   GITHUB_OUTPUT        arquivo de saida do Actions (padrao: stdout)
#   GITHUB_STEP_SUMMARY  arquivo de resumo do Actions (opcional)
# Saida: `relay=`, `api=` e `web=`, cada uma `true|false`.
#
# O ultimo deploy de um sistema e o deployment mais recente do Environment dele cujo `ref`
# e uma tag de versao e que tem algum status `success` no historico. Deployments antigos e bons
# tambem carregam um `inactive` posterior; os que falharam ou foram cancelados nunca tem `success`.
# Deployments com outro ref (por exemplo `main`, do workflow de conectividade) sao ignorados.
#
# Fail-safe: sem deploy anterior, ou com tag/commit ausente ou falha do git, o sistema e publicado.
# Erro da API do GitHub (gh com falha, JSON invalido) aborta o script sem escrever saida,
# e portanto nada e publicado.
set -euo pipefail

# shellcheck source-path=SCRIPTDIR source=non-product-paths.sh
source "$(dirname "${BASH_SOURCE[0]}")/non-product-paths.sh"

TAG_RE='^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
REPOSITORY_RE='^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$'

# Ordem de publicacao: o relay antes da API e a API antes do frontend.
SYSTEMS=(relay api web)
declare -A DIRS=([relay]=sefaz-relay [api]=api [web]=web)
declare -A ENVIRONMENTS=([relay]=sefaz-relay-production [api]=production [web]=web-production)

PAGE_SIZE=100

log() { printf '%s\n' "$*" >&2; }

die() {
  log "$*"
  exit 1
}

# Mantem so caracteres seguros para log e tabela Markdown (nomes de arquivo vem do repositorio).
clean() {
  local s=${1//[^A-Za-z0-9._\/@+-]/?}
  printf '%.100s' "$s"
}

# Imprime a tag do ultimo deploy bem-sucedido de um Environment (vazio se nao houver).
# Retorna 1 em erro da API.
last_deployed_tag() {
  local environment=$1 page=1 response count candidates id ref statuses has_success
  while :; do
    response=$(gh api "repos/${REPOSITORY}/deployments?environment=${environment}&per_page=${PAGE_SIZE}&page=${page}") || return 1
    count=$(jq -er 'if type == "array" then length else error("resposta inesperada") end' <<<"$response") || return 1
    ((count > 0)) || return 0

    candidates=$(jq -r --arg re "$TAG_RE" '.[] | select((.ref // "") | test($re)) | "\(.id) \(.ref)"' <<<"$response") || return 1
    while read -r id ref; do
      [[ -n $id ]] || continue
      statuses=$(gh api "repos/${REPOSITORY}/deployments/${id}/statuses?per_page=${PAGE_SIZE}") || return 1
      has_success=$(jq -r 'if type == "array" then any(.[]; .state == "success") else error("resposta inesperada") end' <<<"$statuses") || return 1
      if [[ $has_success == true ]]; then
        printf '%s' "$ref"
        return 0
      fi
    done <<<"$candidates"

    ((count == PAGE_SIZE)) || return 0
    page=$((page + 1))
  done
}

# Retorna 0 se `path` (package.json ou package-lock.json na raiz do sistema) difere entre
# `base` e `release` somente pelos campos de versao que o Release Please reescreve.
# Arquivo ausente de um dos lados ou JSON invalido: retorna 1 (conta como alterado).
only_version_differs() {
  local base=$1 release=$2 path=$3 filter before after
  case ${path##*/} in
    package.json) filter='del(.version)' ;;
    package-lock.json) filter='del(.version) | del(.packages[""].version)' ;;
    *) return 1 ;;
  esac
  before=$(git show "${base}:${path}" | jq -S "$filter") || return 1
  after=$(git show "${release}:${path}" | jq -S "$filter") || return 1
  [[ $before == "$after" ]]
}

# Define `reason`; retorna 0 se o sistema precisa ser publicado.
needs_deploy() {
  local system=$1 last_tag=$2
  local dir=${DIRS[$system]} base_commit release_commit diff_file path pattern product=0 first=""

  if [[ -z $last_tag ]]; then
    reason="sem deploy anterior (primeiro deploy)"
    return 0
  fi
  if ! base_commit=$(git rev-parse --verify --quiet "refs/tags/${last_tag}^{commit}"); then
    reason="tag do ultimo deploy (${last_tag}) ausente no git"
    return 0
  fi
  if ! release_commit=$(git rev-parse --verify --quiet "refs/tags/${RELEASE_TAG}^{commit}"); then
    reason="tag da release ausente no git"
    return 0
  fi

  diff_file=$(mktemp)
  if ! git diff --name-only --no-renames -z "$base_commit" "$release_commit" -- "$dir" >"$diff_file"; then
    rm -f "$diff_file"
    reason="falha ao comparar ${last_tag} com ${RELEASE_TAG}"
    return 0
  fi

  while IFS= read -r -d '' path; do
    [[ $path == "$dir"/* ]] || continue
    for pattern in "${NON_PRODUCT_PATHS[@]}"; do
      # shellcheck disable=SC2053 # o padrao sem aspas e glob de proposito
      [[ $path == $pattern ]] && continue 2
    done
    if [[ $path == "$dir/package.json" || $path == "$dir/package-lock.json" ]] \
      && only_version_differs "$base_commit" "$release_commit" "$path"; then
      continue
    fi
    product=$((product + 1))
    [[ -n $first ]] || first=$path
  done <"$diff_file"
  rm -f "$diff_file"

  if ((product > 0)); then
    reason="${product} arquivo(s) alterado(s) desde ${last_tag}, ex.: \`$(clean "$first")\`"
    return 0
  fi
  reason="sem mudanca de produto desde ${last_tag}"
  return 1
}

main() {
  [[ ${RELEASE_TAG-} =~ $TAG_RE ]] || die "RELEASE_TAG invalida: $(clean "${RELEASE_TAG-}")"
  [[ ${REPOSITORY-} =~ $REPOSITORY_RE ]] || die "REPOSITORY invalido: $(clean "${REPOSITORY-}")"

  declare -A decision=() last=() why=()
  local system tag reason

  # Resolve tudo antes de escrever qualquer saida: erro da API nao pode deixar saida parcial.
  for system in "${SYSTEMS[@]}"; do
    tag=$(last_deployed_tag "${ENVIRONMENTS[$system]}") \
      || die "Falha ao consultar os deployments do Environment ${ENVIRONMENTS[$system]}."
    last[$system]=$tag
    reason=""
    if needs_deploy "$system" "$tag"; then decision[$system]=true; else decision[$system]=false; fi
    why[$system]=$reason
    log "${system}: deploy=${decision[$system]} (ultimo deploy: ${tag:-nenhum}) - ${reason}"
  done

  if [[ -n ${GITHUB_STEP_SUMMARY-} ]]; then
    {
      echo "### Deploy plan for ${RELEASE_TAG}"
      echo ""
      echo "| System | Last deployed tag | Will deploy | Reason |"
      echo "|---|---|---|---|"
      for system in "${SYSTEMS[@]}"; do
        echo "| ${system} | ${last[$system]:--} | ${decision[$system]} | ${why[$system]} |"
      done
    } >>"$GITHUB_STEP_SUMMARY"
  fi

  for system in "${SYSTEMS[@]}"; do
    printf '%s=%s\n' "$system" "${decision[$system]}" >>"${GITHUB_OUTPUT:-/dev/stdout}"
  done
}

main
