#!/usr/bin/env bash
# Testes dos scripts da CI: detect-changes.sh, check-pr-title.sh e aggregate-ci.sh.
# Bash puro, sem framework. Uso: bash .github/scripts/tests/run.sh
set -uo pipefail

SCRIPTS_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
DETECT="$SCRIPTS_DIR/detect-changes.sh"
TITLE="$SCRIPTS_DIR/check-pr-title.sh"
AGGREGATE="$SCRIPTS_DIR/aggregate-ci.sh"

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

passed=0
failed=0

pass() { passed=$((passed + 1)); }
fail() {
  failed=$((failed + 1))
  printf 'FALHA: %s\n' "$1"
  [[ -z ${2:-} ]] || printf '%s\n' "$2" | sed 's/^/    /'
}

# ---------------------------------------------------------------- detect-changes

REPO="$WORK/repo"
ZERO=0000000000000000000000000000000000000000

git_in_repo() { git -C "$REPO" "$@"; }

new_repo() {
  rm -rf "$REPO"
  git init -q -b main "$REPO"
  git_in_repo config user.name teste
  git_in_repo config user.email teste@example.invalid
  git_in_repo config commit.gpgsign false
  mkdir -p "$REPO"/{api/src,api/.agents,sefaz-relay/src,web/src,web/docs,web/.agents,docs,.github/workflows,.github/compose,.agents}
  : >"$REPO/api/src/a.ts"
  : >"$REPO/api/README.md"
  : >"$REPO/api/.agents/skill.txt"
  : >"$REPO/sefaz-relay/src/b.ts"
  : >"$REPO/web/src/c.tsx"
  : >"$REPO/web/README.md"
  : >"$REPO/web/docs/guide.txt"
  : >"$REPO/web/.agents/skill.txt"
  : >"$REPO/web/.mcp.json"
  : >"$REPO/docs/guide.md"
  : >"$REPO/docs/data.txt"
  : >"$REPO/.agents/skill.txt"
  : >"$REPO/.github/workflows/backend-ci.yml"
  : >"$REPO/LICENSE"
  : >"$REPO/release-please-config.json"
  : >"$REPO/docker-compose.yml"
  : >"$REPO/.env.exemple"
  git_in_repo add -A
  git_in_repo commit -q -m base
  git_in_repo tag base
}

commit_change() { # <mensagem>
  git_in_repo add -A
  git_in_repo commit -q --allow-empty -m "$1"
}

# detect <nome> <api esperado> <relay esperado> <web esperado> <evento> <base> <head>
detect() {
  local name=$1 want_api=$2 want_relay=$3 want_web=$4 event=$5 base=$6 head=$7 out
  out="$WORK/output"
  : >"$out"
  (cd "$REPO" && EVENT_NAME=$event BASE_SHA=$base HEAD_SHA=$head GITHUB_OUTPUT=$out bash "$DETECT" >/dev/null 2>&1)
  local rc=$?
  local got
  got=$(tr '\n' ' ' <"$out")
  if [[ $rc -eq 0 && $got == "api=$want_api relay=$want_relay web=$want_web " ]]; then
    pass
  else
    fail "detect-changes: $name" "rc=$rc esperado='api=$want_api relay=$want_relay web=$want_web' obtido='$got'"
  fi
}

# detect_push <nome> <api> <relay> <web>: compara a tag `base` com o HEAD atual do repositorio de teste.
detect_push() {
  detect "$1" "$2" "$3" "$4" push "$(git_in_repo rev-parse base)" "$(git_in_repo rev-parse HEAD)"
}

test_detect_changes() {
  new_repo
  echo x >>"$REPO/api/src/a.ts"
  commit_change api
  detect_push "somente api" true false false

  new_repo
  echo x >>"$REPO/sefaz-relay/src/b.ts"
  commit_change relay
  detect_push "somente relay" false true false

  new_repo
  echo x >>"$REPO/web/src/c.tsx"
  commit_change web
  detect_push "somente web" false false true

  new_repo
  echo x >>"$REPO/api/src/a.ts"
  echo x >>"$REPO/web/src/c.tsx"
  commit_change api-web
  detect_push "api e web" true false true

  new_repo
  echo x >>"$REPO/web/README.md"
  echo x >>"$REPO/web/docs/guide.txt"
  echo x >>"$REPO/web/.agents/skill.txt"
  echo x >>"$REPO/web/.mcp.json"
  echo x >>"$REPO/api/.agents/skill.txt"
  commit_change web-nonproduct
  detect_push "markdown, docs, agentes e mcp de web/ e agentes de api/ nao disparam" false false false

  new_repo
  echo x >>"$REPO/web/package-lock.json"
  commit_change web-lock
  detect_push "lockfile de web/ dispara web" false false true

  new_repo
  echo x >>"$REPO/docs/data.txt"
  echo x >>"$REPO/docs/guide.md"
  echo x >>"$REPO/.agents/skill.txt"
  echo x >>"$REPO/LICENSE"
  echo x >>"$REPO/release-please-config.json"
  echo '{}' >"$REPO/.release-please-manifest.json"
  commit_change docs
  detect_push "docs, agentes, licenca e release-please nao disparam nada" false false false

  new_repo
  echo x >>"$REPO/api/README.md"
  commit_change md
  detect_push "markdown dentro de api/ nao dispara" false false false

  new_repo
  echo x >>"$REPO/.github/workflows/backend-ci.yml"
  commit_change workflow
  detect_push "workflow dispara tudo" true true true

  new_repo
  mkdir -p "$REPO/.github/scripts"
  echo x >"$REPO/.github/scripts/detect-changes.sh"
  commit_change scripts
  detect_push "scripts de CI disparam tudo" true true true

  new_repo
  echo x >"$REPO/.github/compose/backend-ci.override.yml"
  commit_change compose-ci
  detect_push ".github/compose dispara tudo" true true true

  new_repo
  echo x >"$REPO/.github/dependabot.yml"
  commit_change dependabot
  detect_push "dependabot dispara tudo" true true true

  new_repo
  echo x >"$REPO/.github/workflows/README.md"
  commit_change workflow-md
  detect_push "markdown dentro de .github nao dispara" false false false

  new_repo
  git_in_repo mv api/src/a.ts docs/a.ts.txt
  commit_change rename
  detect_push "renomear de api/ para docs conta a origem" true false false

  new_repo
  git_in_repo rm -q sefaz-relay/src/b.ts
  commit_change delete
  detect_push "remocao de arquivo do relay" false true false

  new_repo
  echo x >>"$REPO/docker-compose.yml"
  commit_change compose
  detect_push "docker-compose dispara api" true false false

  new_repo
  echo x >>"$REPO/.env.exemple"
  commit_change env
  detect_push ".env.exemple dispara api" true false false

  new_repo
  echo x >"$REPO/.trivyignore"
  commit_change trivyignore
  detect_push ".trivyignore dispara api" true false false

  new_repo
  echo x >"$REPO/api/src/with space.ts"
  commit_change space
  detect_push "nome com espaco" true false false

  new_repo
  commit_change empty
  detect_push "diff vazio" false false false

  new_repo
  echo x >>"$REPO/docs/data.txt"
  commit_change docs
  detect push-before-zero true true true push "$ZERO" "$(git_in_repo rev-parse HEAD)"
  detect push-before-vazio true true true push "" "$(git_in_repo rev-parse HEAD)"
  detect "base inexistente" true true true push 1111111111111111111111111111111111111111 "$(git_in_repo rev-parse HEAD)"
  detect "head inexistente" true true true push "$(git_in_repo rev-parse base)" 1111111111111111111111111111111111111111
  detect workflow_dispatch true true true workflow_dispatch "" ""
  detect "evento desconhecido" true true true schedule "$(git_in_repo rev-parse base)" "$(git_in_repo rev-parse HEAD)"
  detect "PR sem base" true true true pull_request "" "$(git_in_repo rev-parse HEAD)"

  # Pull request: a base avancou depois do fork; so valem as mudancas da propria branch (merge base).
  new_repo
  git_in_repo checkout -q -b feature
  echo x >>"$REPO/docs/data.txt"
  commit_change pr-docs
  git_in_repo checkout -q main
  echo x >>"$REPO/sefaz-relay/src/b.ts"
  commit_change main-relay
  detect "PR usa o merge base" false false false pull_request "$(git_in_repo rev-parse main)" "$(git_in_repo rev-parse feature)"
  git_in_repo checkout -q feature
  echo x >>"$REPO/api/src/a.ts"
  commit_change pr-api
  detect "PR com mudanca em api" true false false pull_request "$(git_in_repo rev-parse main)" "$(git_in_repo rev-parse feature)"

  # Falha do git (fora de repositorio): tudo true.
  local out="$WORK/output-norepo" rc got
  mkdir -p "$WORK/norepo"
  : >"$out"
  (cd "$WORK/norepo" && GIT_CEILING_DIRECTORIES=$WORK EVENT_NAME=push BASE_SHA=$ZERO HEAD_SHA=abc GITHUB_OUTPUT=$out bash "$DETECT" >/dev/null 2>&1)
  rc=$?
  got=$(tr '\n' ' ' <"$out")
  if [[ $rc -eq 0 && $got == "api=true relay=true web=true " ]]; then pass; else fail "detect-changes: fora de repositorio" "rc=$rc obtido='$got'"; fi

  (cd "$WORK/norepo" && GIT_CEILING_DIRECTORIES=$WORK EVENT_NAME=push BASE_SHA=1111111111111111111111111111111111111111 HEAD_SHA=2222222222222222222222222222222222222222 GITHUB_OUTPUT=$out bash "$DETECT" >/dev/null 2>&1)
  got=$(tail -n 3 "$out" | tr '\n' ' ')
  if [[ $got == "api=true relay=true web=true " ]]; then pass; else fail "detect-changes: shas desconhecidos fora de repositorio" "obtido='$got'"; fi
}

# ---------------------------------------------------------------- check-pr-title

TITLE_OUT=""
TITLE_RC=0

run_title() { # <titulo> <arquivos separados por espaco>
  local title=$1 files=$2 list
  # shellcheck disable=SC2086 # divisao por palavras intencional
  list=$(printf '%s\n' $files)
  TITLE_OUT=$(PR_TITLE=$title bash "$TITLE" - <<<"$list" 2>&1)
  TITLE_RC=$?
}

# title_case <nome> <pass|fail> <titulo> <arquivos> [regex esperada na saida]
title_case() {
  local name=$1 want=$2 title=$3 files=$4 pattern=${5:-} rc_want=0
  [[ $want == fail ]] && rc_want=1
  run_title "$title" "$files"
  if [[ $TITLE_RC -ne $rc_want ]]; then
    fail "check-pr-title: $name (rc=$TITLE_RC, esperado $rc_want)" "$TITLE_OUT"
    return
  fi
  if [[ -n $pattern ]] && ! grep -Eq -- "$pattern" <<<"$TITLE_OUT"; then
    fail "check-pr-title: $name (saida sem /$pattern/)" "$TITLE_OUT"
    return
  fi
  # Nenhuma linha pode virar comando de workflow alem das anotacoes do proprio script.
  if grep -E '^::' <<<"$TITLE_OUT" | grep -Eqv '^::(error|warning) title=PR title::'; then
    fail "check-pr-title: $name (linha de comando de workflow inesperada)" "$TITLE_OUT"
    return
  fi
  pass
}

API='api/src/main.ts'
DOCS='docs/x.md'

test_pr_title() {
  # Formato (regra a)
  title_case "feat valido" pass "feat(budgets): implementa orçamentos mensais" "api/src/modules/budgets/a.ts" "minor"
  title_case "historico: feat(budgets)" pass "feat(budgets): implementa orçamentos mensais" "api/src/modules/budgets/a.ts docs/x.md" "minor"
  title_case "sem escopo" pass "fix: corrige renovação de sessão" "$API" "patch"
  title_case "escopos por virgula" pass "feat(budgets,accounts): x" "$API"
  title_case "escopos por virgula e espaco" pass "feat(budgets, accounts): x" "$API"
  title_case "escopos por barra" pass "feat(budgets/accounts): x" "$API"
  title_case "escopo com numero e hifen" pass "fix(fiscal-notes2): x" "$API"
  title_case "texto livre" fail "Atualiza coisas" "$API" "fora do padrão"
  title_case "sem dois pontos" fail "feat adiciona x" "$API" "fora do padrão"
  title_case "sem espaco apos dois pontos" fail "feat:adiciona x" "$API" "fora do padrão"
  title_case "tipo invalido" fail "feature: x" "$API" "Tipo inválido"
  title_case "tipo em maiuscula" fail "Feat: x" "$API" "fora do padrão"
  title_case "escopo em maiuscula" fail "feat(Auth): x" "$API" "Escopo inválido"
  title_case "escopo vazio" fail "feat(): x" "$API" "Escopo inválido"
  title_case "escopo com underscore" fail "feat(a_b): x" "$API" "Escopo inválido"
  title_case "escopo com virgula final" fail "feat(a,): x" "$API" "Escopo inválido"
  title_case "descricao vazia" fail "feat: " "$API" "descrição"
  title_case "descricao so espacos" fail "feat:   " "$API" "descrição"
  title_case "descricao com ponto final" fail "fix: corrige x." "$API" "ponto final"
  title_case "titulo vazio" fail "" "$API" "fora do padrão"
  title_case "todos os tipos sem versao aceitos" pass "refactor(auth): x" "$API" "nenhuma versão"
  title_case "build" pass "build(deps): x" "api/package.json" "nenhuma versão"

  # feat/fix/perf exigem arquivo do produto (regra b)
  local files
  for type in feat fix perf; do
    for files in "$DOCS" "api/README.md" ".github/workflows/backend-ci.yml" ".agents/skills/x/SKILL.md" ".claude/settings.json" \
      ".trivyignore" ".env.exemple" "docker-compose.yml" "docker-compose.dev.yml" ".gitignore" ".editorconfig" "LICENSE" "CHANGELOG.md" \
      "release-please-config.json" ".release-please-manifest.json" "api/test/helpers/x.ts" "sefaz-relay/test/x.test.mjs" \
      "api/src/a.spec.ts" "web/src/a.spec.tsx" "api/src/a.test.ts" "web/src/a.test.tsx" "api/test/a.e2e-spec.ts" "api/src/a.integration-spec.ts" \
      "scripts/run.sh" "$DOCS .github/x.yml api/src/a.spec.ts"; do
      title_case "$type sem arquivo de produto ($files)" fail "$type(billing): x" "$files" "Use 'ci', 'docs', 'test' ou 'chore'"
    done
    title_case "$type sem arquivos" fail "$type(billing): x" "" "nenhum arquivo do produto"
    title_case "$type com produto misturado a docs" pass "$type(billing): x" "$DOCS $API"
    title_case "$type com package.json" pass "$type(deps): x" "api/package.json api/package-lock.json"
    title_case "$type no relay" pass "$type(sefaz-relay): x" "sefaz-relay/src/server.ts"
    title_case "$type em web/ e produto" pass "$type(web): x" "web/src/app.tsx" "patch|minor"
    title_case "$type so com teste de web/ ($type)" fail "$type(web): x" "web/src/x.test.tsx" "Use 'ci', 'docs', 'test' ou 'chore'"
    for files in "web/README.md" "web/docs/x.md" "web/docs/img.png" "web/.agents/skills/x/SKILL.md" "web/.claude/settings.json" "web/.mcp.json" \
      "web/.env.example" "api/.agents/skills/x/SKILL.md" "api/.claude/settings.json" "web/src/tests/setup.ts" "web/src/tests/utils/render.tsx" \
      "web/docs/x.md web/src/x.test.tsx web/src/tests/setup.ts"; do
      title_case "$type sem produto em web/ ($files)" fail "$type(web): x" "$files" "Use 'ci', 'docs', 'test' ou 'chore'"
    done
    title_case "$type com web/ e docs de web/" pass "$type(web): x" "web/docs/x.md web/src/x.tsx"
    title_case "$type com package.json de web/" pass "$type(deps): x" "web/package.json web/package-lock.json"
    title_case "$type com scripts do relay" pass "$type(sefaz-relay): x" "sefaz-relay/scripts/lint-check.mjs"
  done
  title_case "perf gera patch" pass "perf(db): x" "$API" "patch"
  title_case "feat gera minor" pass "feat(db): x" "$API" "minor"
  title_case "revert gera patch" pass "revert: desfaz x" "$API" "patch"
  title_case "revert so de docs" pass "revert(docs): desfaz x" "$DOCS" "patch"

  # Escopo que nomeia trabalho fora do produto (regra c)
  local scope
  for type in feat fix perf; do
    for scope in ci cd actions docs specs agents skills review test tests release repository; do
      title_case "$type($scope) com arquivo de produto" fail "$type($scope): x" "$API" "escopo '$scope'"
    done
  done
  title_case "escopo misto com ci" fail "fix(api,ci): x" "$API" "escopo 'ci'"
  title_case "escopo misto com barra e espaco" fail "fix(api, docs): x" "$API" "escopo 'docs'"
  title_case "escopo sugere tipo ci" fail "fix(actions): x" "$API" "Use o tipo 'ci'"
  title_case "escopo sugere tipo test" fail "feat(tests): x" "$API" "Use o tipo 'test'"
  title_case "escopo similar mas valido" pass "fix(ci-cd-metrics): x" "$API"
  title_case "escopo deps e permitido" pass "fix(deps): x" "api/package.json" "patch"
  title_case "ci com escopo ci passa" pass "ci(ci): x" ".github/workflows/a.yml" "nenhuma versão"

  # Tipos sem versao com arquivo de produto: so aviso (regra d)
  for type in docs test ci; do
    title_case "$type com produto avisa" pass "$type(api): x" "$API" "::warning title=PR title::'$type' não gera versão"
    title_case "$type sem produto nao avisa" pass "$type(api): x" "$DOCS" "nenhuma versão"
    run_title "$type(api): x" "$DOCS"
    grep -q '::warning' <<<"$TITLE_OUT" && fail "check-pr-title: $type sem produto nao deve avisar" "$TITLE_OUT"
  done
  title_case "style avisa sobre layout" pass "style(web): ajusta espacamento" "web/src/app.css" "'style' é formatação de código, não layout visual"
  title_case "style de web/ com produto avisa" pass "style(web): ajusta espacamento" "web/src/x.tsx" "::warning title=PR title::'style' não gera versão"
  title_case "style com produto continua passando" pass "style: prettier" "$API" "nenhuma versão"
  title_case "chore com produto nao avisa" pass "chore(api): x" "$API" "nenhuma versão"
  run_title "chore(api): x" "$API"
  grep -q '::warning' <<<"$TITLE_OUT" && fail "check-pr-title: chore nao deve avisar" "$TITLE_OUT"

  # Mudanca incompativel (regra e): so aviso, conta como minor em 0.x
  title_case "feat! avisa" pass "feat(api)!: remove campo" "$API" "::warning title=PR title::'!' indica mudança incompatível"
  title_case "feat! conta minor" pass "feat(api)!: remove campo" "$API" "Efeito na versão ao promover para main: minor"
  title_case "fix! conta minor" pass "fix!: x" "$API" "minor"
  title_case "feat! sem produto continua reprovado" fail "feat!: x" "$DOCS" "gera versão"
  title_case "chore! conta minor" pass "chore(deps)!: x" "api/package.json" "minor"

  # Titulos reais (regra f e historico)
  title_case "release-please" pass "chore(main): release 0.5.0" "CHANGELOG.md .release-please-manifest.json api/package.json api/package-lock.json" "nenhuma versão"
  title_case "dependabot" pass "chore(deps): bump the npm-minor-patch group in /api with 3 updates" "api/package.json api/package-lock.json" "nenhuma versão"
  title_case "dependabot dev" pass "chore(deps-dev): bump typescript from 5.1.0 to 5.2.0 in /api" "api/package.json"
  title_case "dependabot actions" pass "chore(deps): bump actions/checkout from 6.0.0 to 6.1.0" ".github/workflows/backend-ci.yml"
  title_case "promocao" pass "chore(release): promove develop para main" "$API $DOCS .github/workflows/a.yml" "nenhuma versão"
  title_case "historico: fix(ci) .trivyignore" fail "fix(ci): adiciona 5 novos CVEs upstream de tar@7.5.22 do npm global no .trivyignore" ".trivyignore" "Use 'ci', 'docs', 'test' ou 'chore'"
  title_case "historico: feat(docs) skill" fail "feat(docs): adiciona skill modular-documentation" ".agents/skills/modular-documentation/SKILL.md docs/platform/x.md AGENTS.md" "gera versão"
  title_case "historico: fix(ci) relay" fail "fix(ci): isola environment do sefaz-relay, adiciona Trivy na CI e atualiza parse5" ".github/workflows/backend-cd.yml sefaz-relay/package.json sefaz-relay/package-lock.json" "escopo 'ci'"
  title_case "historico: ci(trivy)" pass "ci(trivy): adiciona Trivy na CI" ".github/workflows/backend-ci.yml" "nenhuma versão"

  # Entrada maliciosa: nada do titulo pode virar comando de workflow ou executar.
  local nl
  nl=$'\n'
  title_case "quebra de linha com comando" fail "fix: x${nl}::error::pwn" "$API" "caracteres de controle"
  title_case "retorno de carro" fail "fix: x"$'\r'"::warning::pwn" "$API" "caracteres de controle"
  title_case "tab" fail "fix: x"$'\t'"y" "$API" "caracteres de controle"
  title_case "comando no escopo" fail "fix(::error::pwn): x" "$API" "Escopo inválido"
  title_case "comando na descricao" pass "fix: boom ::warning::pwn ::set-output name=a::b" "$API" "patch"
  run_title "fix: boom ::warning::pwn" "$API"
  grep -q '^::warning::pwn' <<<"$TITLE_OUT" && fail "check-pr-title: comando na descricao nao pode vazar" "$TITLE_OUT"
  grep -q '::warning::pwn' <<<"$TITLE_OUT" && fail "check-pr-title: '::' deve ser neutralizado no eco do titulo" "$TITLE_OUT"
  run_title "::error::pwn" "$API"
  grep -q '::error::pwn' <<<"$TITLE_OUT" && fail "check-pr-title: titulo iniciando com comando" "$TITLE_OUT"

  local marker="$WORK/executado"
  title_case "substituicao de comando e literal" pass "fix: \$(touch $marker) \`touch $marker\`" "$API" "patch"
  if [[ -e $marker ]]; then fail "check-pr-title: titulo executou comando"; else pass; fi
  title_case "substituicao de comando no escopo" fail "fix(\$(touch $marker)): x" "$API" "fora do padrão"
  if [[ -e $marker ]]; then fail "check-pr-title: escopo executou comando"; else pass; fi

  # Nomes de arquivo hostis nao quebram a analise.
  title_case "arquivo com nome estranho" pass "fix: x" "api/src/\$(id).ts" "patch"

  # Arquivo de lista em vez de stdin.
  printf '%s\n' "$API" >"$WORK/files.txt"
  local out
  if out=$(PR_TITLE="fix: x" bash "$TITLE" "$WORK/files.txt" 2>&1); then pass; else fail "check-pr-title: lista por arquivo" "$out"; fi
}

# ---------------------------------------------------------------- aggregate-ci

# needs_json <changes> <api> <relay> <web> <quality> <relay-quality> <web-quality> <tests> <integration> <smoke> <security>
needs_json() {
  jq -cn \
    --arg changes "$1" --arg api "$2" --arg relay "$3" --arg web "$4" \
    --arg quality "$5" --arg rq "$6" --arg wq "$7" --arg tests "$8" --arg integration "$9" --arg smoke "${10}" --arg security "${11}" '
    {
      changes: { result: $changes, outputs: { api: $api, relay: $relay, web: $web } },
      quality: { result: $quality, outputs: {} },
      "sefaz-relay-quality": { result: $rq, outputs: {} },
      "web-quality": { result: $wq, outputs: {} },
      tests: { result: $tests, outputs: {} },
      integration: { result: $integration, outputs: {} },
      "container-smoke": { result: $smoke, outputs: {} },
      "workflow-security": { result: $security, outputs: {} }
    }'
}

# agg_case <nome> <pass|fail> <json> [regex esperada na saida]
agg_case() {
  local name=$1 want=$2 json=$3 pattern=${4:-} out rc rc_want=0
  [[ $want == fail ]] && rc_want=1
  out=$(NEEDS_JSON=$json bash "$AGGREGATE" 2>&1)
  rc=$?
  if [[ $rc -ne $rc_want ]]; then
    fail "aggregate-ci: $name (rc=$rc, esperado $rc_want)" "$out"
  elif [[ -n $pattern ]] && ! grep -Eq -- "$pattern" <<<"$out"; then
    fail "aggregate-ci: $name (saida sem /$pattern/)" "$out"
  else
    pass
  fi
}

test_aggregate() {
  local S=success K=skipped
  agg_case "tudo com sucesso" pass "$(needs_json $S true true true $S $S $S $S $S $S $S)" "CI aprovada"
  agg_case "so api (relay e web pulados com categoria false)" pass "$(needs_json $S true false false $S $K $K $S $S $S $S)" "sefaz-relay-quality: skipped \(relay=false\)"
  agg_case "so relay (jobs da api e web pulados com categoria false)" pass "$(needs_json $S false true false $K $S $K $K $K $K $S)" "quality: skipped \(api=false\)"
  agg_case "so web (jobs da api e relay pulados com categoria false)" pass "$(needs_json $S false false true $K $K $S $K $K $K $S)" "web-quality: success \(web=true\)"
  agg_case "nada a rodar alem de workflow-security" pass "$(needs_json $S false false false $K $K $K $K $K $K $S)" "CI aprovada"
  agg_case "web pulado com categoria false" pass "$(needs_json $S true true false $S $S $K $S $S $S $S)" "web-quality: skipped \(web=false\)"
  agg_case "pulado com categoria true" fail "$(needs_json $S true true false $S $K $K $S $S $S $S)" "sefaz-relay-quality: skipped \(relay=true\) -> FALHA: pulado"
  agg_case "web pulado com categoria true" fail "$(needs_json $S false false true $K $K $K $K $K $K $S)" "web-quality: skipped \(web=true\) -> FALHA: pulado"
  agg_case "web falhou" fail "$(needs_json $S false false true $K $K failure $K $K $K $S)" "web-quality: failure \(web=true\) -> FALHA"
  agg_case "web falhou com categoria false" fail "$(needs_json $S true true false $S $S failure $S $S $S $S)" "web-quality: failure \(web=false\) -> FALHA"
  agg_case "web cancelado" fail "$(needs_json $S true true true $S $S cancelled $S $S $S $S)" "web-quality: cancelled \(web=true\) -> FALHA"
  agg_case "web ausente de needs" fail "$(needs_json $S true true true $S $S $S $S $S $S $S | jq -c 'del(."web-quality")')" "web-quality: ausente de needs"
  agg_case "api pulada com categoria true" fail "$(needs_json $S true false false $K $K $K $S $S $S $S)" "quality: skipped \(api=true\) -> FALHA"
  agg_case "workflow-security pulado" fail "$(needs_json $S false false false $K $K $K $K $K $K $K)" "workflow-security: skipped -> FALHA"
  agg_case "falha em job" fail "$(needs_json $S true true true $S $S $S $S $S failure $S)" "container-smoke: failure \(api=true\) -> FALHA"
  agg_case "falha em job de categoria false" fail "$(needs_json $S false true false $K $S $K failure $K $K $S)" "tests: failure \(api=false\) -> FALHA"
  agg_case "cancelado" fail "$(needs_json $S true true true $S $S $S cancelled $S $S $S)" "tests: cancelled \(api=true\) -> FALHA"
  agg_case "changes falhou" fail "$(needs_json failure '' '' '' $K $K $K $K $K $K $S)" "changes: failure"
  agg_case "changes cancelado" fail "$(needs_json cancelled '' '' '' $K $K $K $K $K $K $S)" "changes: cancelled"
  agg_case "changes pulado" fail "$(needs_json skipped '' '' '' $K $K $K $K $K $K $S)" "changes: skipped"
  agg_case "changes ausente" fail '{"quality":{"result":"success","outputs":{}}}' "changes: ausente"
  agg_case "saida da categoria vazia exige execucao" fail "$(needs_json $S '' '' '' $K $K $K $K $K $K $S)" "FALHA"
  agg_case "job conhecido ausente de needs" fail "$(needs_json $S true true true $S $S $S $S $S $S $S | jq -c 'del(.integration)')" "integration: ausente de needs"
  agg_case "job novo desconhecido pulado" fail "$(needs_json $S true true true $S $S $S $S $S $S $S | jq -c '. + {novo: {result: "skipped", outputs: {}}}')" "novo: skipped -> FALHA"
  agg_case "job novo desconhecido com sucesso" pass "$(needs_json $S true true true $S $S $S $S $S $S $S | jq -c '. + {novo: {result: "success", outputs: {}}}')" "novo: success"
  agg_case "json invalido" fail "isto nao e json" "NEEDS_JSON invalido"
  agg_case "json vazio" fail "{}" "changes: ausente"

  local out
  if out=$(NEEDS_JSON="" bash "$AGGREGATE" 2>&1); then fail "aggregate-ci: NEEDS_JSON vazio deveria falhar" "$out"; else pass; fi
  if out=$(env -u NEEDS_JSON bash "$AGGREGATE" 2>&1); then fail "aggregate-ci: NEEDS_JSON ausente deveria falhar" "$out"; else pass; fi
}

# ---------------------------------------------------------------- shellcheck

test_shellcheck() {
  if ! command -v shellcheck >/dev/null 2>&1; then
    echo "shellcheck indisponivel: etapa ignorada."
    return
  fi
  local out
  if out=$(cd "$SCRIPTS_DIR/.." && shellcheck -x scripts/*.sh scripts/tests/run.sh compose/check-published-ports.sh 2>&1); then
    pass
  else
    fail "shellcheck" "$out"
  fi
}

test_detect_changes
test_pr_title
test_aggregate
test_shellcheck

printf '\n%d aprovados, %d reprovados\n' "$passed" "$failed"
[[ $failed -eq 0 ]]
