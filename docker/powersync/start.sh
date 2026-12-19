#!/usr/bin/env bash
# Start local PowerSync against the local Supabase Docker stack.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="$ROOT/docker/powersync/docker-compose.yml"
DB_CONTAINER="supabase_db_ABStrack"
# Local-only replication password. Matches PS_DATA_SOURCE_URI in docker-compose.yml.
POWERSYNC_ROLE_PASSWORD="powersync"

if ! docker inspect "$DB_CONTAINER" >/dev/null 2>&1; then
  echo "Local Supabase is not running. From the repo root:" >&2
  echo "  pnpm dlx supabase start" >&2
  exit 1
fi

if ! docker network inspect supabase_network_ABStrack >/dev/null 2>&1; then
  echo "Docker network supabase_network_ABStrack is missing. Start local Supabase first." >&2
  exit 1
fi

# Migrations create powersync_role with no password. Set a local-only password
# after every start / db reset so PowerSync can connect.
docker exec "$DB_CONTAINER" psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c "ALTER ROLE powersync_role WITH LOGIN REPLICATION BYPASSRLS PASSWORD '${POWERSYNC_ROLE_PASSWORD}';"

docker compose -f "$COMPOSE_FILE" up -d --wait

echo
echo "PowerSync is up: http://127.0.0.1:8080"
echo "Liveness:        http://127.0.0.1:8080/probes/liveness"
echo "Set apps/mobile/.env EXPO_PUBLIC_POWERSYNC_URL=http://127.0.0.1:8080"
