#!/usr/bin/env bash
# Falha se o Compose renderizado publicar qualquer porta fora de 127.0.0.1 ou se o
# bullmq-redis publicar porta no compose base (sem docker-compose.dev.yml).
#
# Uso: .github/compose/check-published-ports.sh <env-file>
# Executa somente `docker compose config`; nao sobe nenhum container.
set -euo pipefail

env_file="${1:?uso: $0 <env-file>}"
loopback="127.0.0.1"

# Conjuntos de arquivos Compose usados pelo desenvolvimento local e pelo smoke da CI.
compose_sets=(
  "-f docker-compose.yml"
  "-f docker-compose.yml -f docker-compose.dev.yml"
  "-f docker-compose.yml -f .github/compose/backend-ci.override.yml"
)

status=0
for files in "${compose_sets[@]}"; do
  # shellcheck disable=SC2086
  rendered="$(docker compose --env-file "$env_file" $files config --format json)"

  exposed="$(jq -r --arg loopback "$loopback" '
    .services | to_entries[] | .key as $service
    | (.value.ports // [])[]
    | select((.host_ip // "") != $loopback)
    | "\($service): \(.published // "?")->\(.target) host_ip=\(.host_ip // "0.0.0.0 (implicito)")"
  ' <<<"$rendered")"

  if [ -n "$exposed" ]; then
    echo "::error::Portas publicadas fora de ${loopback} em [${files}]:"
    echo "$exposed"
    status=1
  fi
done

# O Redis do BullMQ so pode ser publicado (em loopback) pelo docker-compose.dev.yml.
base_bullmq_ports="$(
  docker compose --env-file "$env_file" -f docker-compose.yml config --format json \
    | jq -r '.services["bullmq-redis"].ports // [] | length'
)"
if [ "$base_bullmq_ports" != "0" ]; then
  echo "::error::bullmq-redis nao deve publicar portas no docker-compose.yml base."
  status=1
fi

exit "$status"
