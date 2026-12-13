#!/bin/sh
# Fails when apps/backend/src/entities/ differs from what
# `moon run backend:codegen` writes, including deleted and extra files.
# Generates into a temporary folder, so it writes nothing in the checkout and
# passes before fresh output is committed. Needs Docker: the generator starts
# PostgreSQL in a container.
#
# Usage: check-codegen.sh, from the repository root. Run by the check-codegen
# task.

set -eu

entities=apps/backend/src/entities

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

cargo run --quiet --locked -p entity-codegen -- "$tmp/entities" >/dev/null

if ! diff -r "$entities" "$tmp/entities"; then
  echo "$entities is stale or was edited by hand. Run \`moon run backend:codegen\` and commit the result." >&2
  exit 1
fi
