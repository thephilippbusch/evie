#!/bin/sh
# Checks the dependencies of the backend's context crates and its kernel, the
# crates in apps/backend/crates/ (see docs/architecture/README.md):
#
# - cargo-deny, with apps/backend/crates/deny.toml: no infrastructure crate,
#   not even through another crate. Each crate is its own graph, since the app
#   crate next to them may use them all.
# - jq on `cargo metadata`: a context crate depends on no workspace crate but
#   the kernel, and the kernel on none. cargo-deny can't express this: its bans
#   take no globs, and a crate would match its own ban.
#
# Run from the repository root by `moon run backend:check-architecture`.

set -eu

crates=apps/backend/crates
kernel=backend-core

set -- "$crates"/*/Cargo.toml
if [ ! -e "$1" ]; then
  printf 'architecture: no crate in %s yet, nothing to check\n' "$crates"
  exit 0
fi

status=0
for manifest in "$@"; do
  cargo deny --log-level error --manifest-path "$manifest" --config "$crates/deny.toml" check bans || status=1
done

problems=$(cargo metadata --no-deps --format-version 1 --locked | jq -r \
  --arg dir "$(pwd -P)/$crates/" --arg root "$(pwd -P)/" --arg kernel "$kernel" '
  .packages[]
  | select(.manifest_path | startswith($dir))
  | . as $crate
  | .dependencies[]
  | select(.path != null and .kind != "dev")
  | select($crate.name == $kernel or .name != $kernel)
  | "\($crate.manifest_path | ltrimstr($root)): depends on the workspace crate `\(.name)`; "
    + if $crate.name == $kernel then "the kernel depends on none"
      else "a context crate depends only on `\($kernel)`; reach other contexts through a driven port" end')

if [ -n "$problems" ]; then
  printf '%s\n' "$problems" >&2
  status=1
fi

if [ "$status" -ne 0 ]; then
  printf 'architecture problems found; see docs/architecture/README.md\n' >&2
  exit 1
fi
printf 'architecture: no problems found\n'
