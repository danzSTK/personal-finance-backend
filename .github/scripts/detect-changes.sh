#!/usr/bin/env bash
# Decide quais categorias da CI precisam rodar, a partir dos arquivos alterados.
#
# Entrada (variaveis de ambiente):
#   EVENT_NAME  pull_request | push | workflow_dispatch (ou outro)
#   BASE_SHA    pull_request: base.sha; push: sha anterior ao push (before)
#   HEAD_SHA    pull_request: head.sha; push: sha apos o push (after)
#   GITHUB_OUTPUT  arquivo de saida do Actions (padrao: stdout)
# Saida: uma linha `<categoria>=true|false` por categoria em CATEGORIES.
#
# Fail-safe: sem base confiavel (dispatch, before zerado ou ausente, commit
# desconhecido, falha do git) todas as categorias ficam `true`.
set -euo pipefail

# Para incluir uma pasta nova, adicione a categoria aqui, uma regra
# em RULES e o job/mapeamento correspondente (ver docs/platform/ci-cd/continuous-integration.md).
CATEGORIES=(api relay web)

# `padrao|categorias`: a primeira regra que casar vence; categorias vazias = nao dispara nada.
# O padrao usa glob do bash, onde `*` tambem atravessa `/`.
RULES=(
  # Markdown nunca dispara a CI, mesmo dentro de api/.
  '*.md|'
  # Arquivos compartilhados disparam todas as categorias.
  '.github/workflows/*|api relay web'
  '.github/scripts/*|api relay web'
  '.github/compose/*|api relay web'
  '.github/actions/*|api relay web'
  '.github/dependabot.yml|api relay web'
  # Instrucoes e skills de agentes e docs do frontend nao disparam nada.
  'api/.agents/*|'
  'api/.claude/*|'
  'web/.agents/*|'
  'web/.claude/*|'
  'web/.mcp.json|'
  'web/docs/*|'
  # Pastas de produto.
  'api/*|api'
  'sefaz-relay/*|relay'
  'web/*|web'
  # Arquivos de raiz que o smoke test do container le.
  'docker-compose*.yml|api'
  '.env.exemple|api'
  '.trivyignore|api'
)

log() { printf '%s\n' "$*" >&2; }

declare -A selected=()
for category in "${CATEGORIES[@]}"; do selected[$category]=false; done

select_all() {
  for category in "${CATEGORIES[@]}"; do selected[$category]=true; done
}

classify() {
  local path=$1 rule pattern targets category
  for rule in "${RULES[@]}"; do
    pattern=${rule%%|*}
    targets=${rule#*|}
    # shellcheck disable=SC2053 # o padrao sem aspas e glob de proposito
    if [[ $path == $pattern ]]; then
      for category in $targets; do selected[$category]=true; done
      return 0
    fi
  done
  return 0
}

emit() {
  local category
  for category in "${CATEGORIES[@]}"; do
    printf '%s=%s\n' "$category" "${selected[$category]}"
  done >>"${GITHUB_OUTPUT:-/dev/stdout}"
  for category in "${CATEGORIES[@]}"; do
    log "  $category: ${selected[$category]}"
  done
}

# Define `diff_base` e `diff_head`; retorna 1 quando nao ha base confiavel.
resolve_range() {
  local base=${BASE_SHA:-} head=${HEAD_SHA:-}
  case ${EVENT_NAME:-} in
    pull_request)
      [[ -n $base && -n $head ]] || return 1
      git cat-file -e "${base}^{commit}" 2>/dev/null || return 1
      git cat-file -e "${head}^{commit}" 2>/dev/null || return 1
      diff_base=$(git merge-base "$base" "$head" 2>/dev/null) || return 1
      [[ -n $diff_base ]] || return 1
      diff_head=$head
      ;;
    push)
      [[ -n $base && -n $head && $base != "0000000000000000000000000000000000000000" ]] || return 1
      git cat-file -e "${base}^{commit}" 2>/dev/null || return 1
      git cat-file -e "${head}^{commit}" 2>/dev/null || return 1
      diff_base=$base
      diff_head=$head
      ;;
    *)
      return 1
      ;;
  esac
}

main() {
  local diff_base diff_head path
  log "Evento: ${EVENT_NAME:-desconhecido}"

  if ! resolve_range; then
    log "Base de comparacao indisponivel: executando todas as categorias."
    select_all
    emit
    return 0
  fi

  changed=$(mktemp)
  trap 'rm -f "$changed"' EXIT
  # --no-renames lista origem e destino de renomeacoes; -z preserva nomes com caracteres especiais.
  if ! git diff --name-only --no-renames -z "$diff_base" "$diff_head" >"$changed" 2>/dev/null; then
    log "Falha ao listar arquivos alterados: executando todas as categorias."
    select_all
    emit
    return 0
  fi

  log "Comparando ${diff_base:0:12}..${diff_head:0:12}"
  while IFS= read -r -d '' path; do
    log "  alterado: ${path//[[:cntrl:]]/?}"
    classify "$path"
  done <"$changed"
  emit
}

main
