#!/bin/sh
# Runs the Claude Code guardrails in pre-tool-use.ts with bun. Registered as
# the PreToolUse hook in .claude/settings.json.
#
# Claude Code lets a tool call through on any exit code but 2, so a missing
# bun exits 2 here instead of letting every call through unchecked.

if ! command -v bun > /dev/null 2>&1; then
  printf 'Blocked by scripts/pre-tool-use.sh: bun is not available, so the guardrails cannot check this call. Ask the user to run, in the repository root: proto trust && proto install\n' >&2
  exit 2
fi
exec bun "$(dirname -- "$0")/pre-tool-use.ts"
