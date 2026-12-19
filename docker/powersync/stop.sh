#!/usr/bin/env bash
# Stop the local PowerSync Compose stack. Leaves local Supabase running.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
docker compose -f "$ROOT/docker/powersync/docker-compose.yml" down
