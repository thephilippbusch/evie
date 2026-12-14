#!/bin/sh
# Fails when the auth schema or its migrations are stale:
#
# - src/server/platform/auth/authSchema.ts differs from what
#   `moon run frontend:codegen` generates from the BetterAuth config.
# - drizzle-kit would generate a new migration from authSchema.ts, or change a
#   file in drizzle/.
#
# Generates into temporary folders, so it writes nothing in the checkout and
# needs no database.
#
# Usage: check-codegen.sh, from apps/frontend. Run by the check-codegen task.

set -eu

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

schema=src/server/platform/auth/authSchema.ts

sh scripts/generate-auth-schema.sh "$tmp/authSchema.ts"
if ! diff "$schema" "$tmp/authSchema.ts"; then
  echo "$schema is stale or was edited by hand. Run \`moon run frontend:codegen\` and commit the result." >&2
  exit 1
fi

cp -R drizzle "$tmp/drizzle"
# drizzle-kit prefixes an absolute `out` with "./" when it reads the snapshots,
# so it gets the temporary folder as a relative path.
out=$(node -e 'console.log(require("node:path").relative(process.cwd(), process.argv[1]))' "$tmp/drizzle")
DRIZZLE_OUT="$out" drizzle-kit generate > "$tmp/log" 2>&1 || {
  cat "$tmp/log" >&2
  exit 1
}
if ! diff -r drizzle "$tmp/drizzle"; then
  echo 'drizzle/ is stale: authSchema.ts has changes without a migration. Run `moon run frontend:generate-migration -- --name <name>`, review the SQL and commit it.' >&2
  exit 1
fi
# drizzle-kit exits with 0 on some errors, such as a missing snapshot.
if ! grep -q 'No schema changes' "$tmp/log"; then
  cat "$tmp/log" >&2
  echo 'drizzle-kit generate failed.' >&2
  exit 1
fi
