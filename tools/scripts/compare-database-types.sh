#!/usr/bin/env bash
# Compare committed Supabase TypeScript types with a freshly generated types file.
#
# Prettier 3 skips paths ignored by .gitignore by default. The repo .gitignore contains
# `tmp`, so compare files under /tmp would otherwise stay unformatted. This script
# copies both files into a workspace temp dir, formats with prettier.database-types.json,
# then strips the __InternalSupabase metadata block (cloud vs local/self-hosted disagree
# on whether it is present and which PostgrestVersion it reports).

set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: $0 <committed-types.ts> <generated-types.ts>" >&2
  exit 2
fi

COMMITTED_SRC="$1"
GENERATED_SRC="$2"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TYPES_PRETTIER="$ROOT/prettier.database-types.json"
PRETTIER_IGNORE="$ROOT/.prettierignore"

if [[ ! -f "$COMMITTED_SRC" ]]; then
  echo "Committed types file not found: $COMMITTED_SRC" >&2
  exit 2
fi
if [[ ! -f "$GENERATED_SRC" ]]; then
  echo "Generated types file not found: $GENERATED_SRC" >&2
  exit 2
fi

WORKDIR="$(mktemp -d "$ROOT/.ci-db-types.XXXXXX")"
trap 'rm -rf "$WORKDIR"' EXIT

# CI compares from `export type Json` downward so a preserved file header does not fail the diff.
awk '/^export type Json/{flag=1} flag' "$COMMITTED_SRC" > "$WORKDIR/committed.ts"
awk '/^export type Json/{flag=1} flag' "$GENERATED_SRC" > "$WORKDIR/generated.ts"

pnpm exec prettier \
  --config "$TYPES_PRETTIER" \
  --ignore-path "$PRETTIER_IGNORE" \
  --write \
  "$WORKDIR/committed.ts" \
  "$WORKDIR/generated.ts"

# Cloud, local Docker, and self-hosted gen types may disagree on this metadata block.
perl -0pi -e 's/\n[ \t]*\/\/ Allows to automatically instantiate createClient with right options\n[ \t]*\/\/ instead of createClient<Database, \{ PostgrestVersion: '\''XX'\'' \}>\(URL, KEY\)\n[ \t]*__InternalSupabase: \{\n[ \t]*PostgrestVersion: "[^"]+"\n[ \t]*\}\n/\n/ms' \
  "$WORKDIR/committed.ts" \
  "$WORKDIR/generated.ts"

perl -0pi -e 's/\n+\z/\n/' "$WORKDIR/committed.ts" "$WORKDIR/generated.ts"

if diff -u "$WORKDIR/committed.ts" "$WORKDIR/generated.ts"; then
  echo "Database types match."
  exit 0
fi

exit 1
