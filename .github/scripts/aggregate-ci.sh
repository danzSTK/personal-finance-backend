#!/usr/bin/env bash
# Avalia o resultado dos jobs da CI para o check agregado `CI`.
#
# Entrada: NEEDS_JSON = toJSON(needs) do job agregador.
# Regras:
#   - `changes` precisa ter terminado com sucesso (sem ele nao ha como saber o que devia rodar);
#   - `failure` e `cancelled` reprovam;
#   - `skipped` so e aceito quando a categoria do job saiu `false` em `changes`;
#   - job conhecido ausente de `needs` reprova; job fora de JOB_CATEGORIES e obrigatorio
#     (um job novo nunca passa silenciosamente).
# Saida: resumo por job e codigo 1 se algo reprovou.
set -euo pipefail

# job (id) -> categoria de detect-changes.sh; `null` = sempre obrigatorio.
# Ao incluir um job ou categoria nova, atualize tambem o `if:` do job no workflow.
JOB_CATEGORIES='{
  "quality": "api",
  "sefaz-relay-quality": "relay",
  "web-quality": "web",
  "tests": "api",
  "integration": "api",
  "container-smoke": "api",
  "workflow-security": null
}'

: "${NEEDS_JSON:?NEEDS_JSON nao definido}"

# Linhas `ok|fail<TAB>texto`. Capturar antes do loop faz um JSON invalido derrubar o script (set -e).
report=$(
  jq -r --argjson categories "$JOB_CATEGORIES" '
    . as $needs
    | ($needs.changes.result // "ausente") as $changes_result
    | (
        [ {
            verdict: (if $changes_result == "success" then "ok" else "fail" end),
            text: "changes: \($changes_result)"
          } ]
        +
        [ $needs | to_entries[] | select(.key != "changes")
          | .key as $job
          | .value.result as $result
          | $categories[$job] as $cat
          # Sem saida da categoria (ou diferente de "false") a execucao e obrigatoria.
          | (if $cat == null then true
             else (($needs.changes.outputs[$cat] // "true") != "false") end) as $required
          | (if $result == "success" then "ok"
             elif $result == "skipped" and ($required | not) then "ok"
             else "fail" end) as $verdict
          | {
              verdict: $verdict,
              text: (
                "\($job): \($result)"
                + (if $cat == null then "" else " (\($cat)=\($needs.changes.outputs[$cat] // "ausente"))" end)
                + (if $verdict == "ok" then ""
                   elif $result == "skipped" then " -> FALHA: pulado, mas a categoria exige execucao"
                   else " -> FALHA" end)
              )
            }
        ]
        +
        [ $categories | keys[] | select(in($needs) | not)
          | { verdict: "fail", text: "\(.): ausente de needs -> FALHA" } ]
      )
    | .[] | "\(.verdict)\t\(.text)"
  ' <<<"$NEEDS_JSON"
) || {
  echo "NEEDS_JSON invalido: nao foi possivel avaliar os jobs."
  exit 1
}

failed=0
while IFS=$'\t' read -r verdict text; do
  printf '%s\n' "$text"
  [[ $verdict == ok ]] || failed=1
done <<<"$report"

if ((failed != 0)); then
  echo "CI reprovada."
  exit 1
fi
echo "CI aprovada."
