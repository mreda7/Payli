#!/usr/bin/env bash
# Serializes local E2E runs across the ticket sessions of one user story (/implement-us).
# Their worktrees share the E2E ports and database (apps/web/e2e/env.ts), so two runs at
# once would collide. The lock is a directory (mkdir is atomic) holding the owner's PID:
# it is released when the command exits, and a lock whose owner is gone (killed session)
# is taken over instead of blocking every later run.
#
# Usage: e2e-lock.sh <lock_dir> <command> [args...]
#   e.g. e2e-lock.sh /tmp/story/e2e.lock pnpm test:e2e
# Exit code: the command's own.
set -euo pipefail

lock="${1:?lock dir required}"; shift
(( $# > 0 )) || { echo "usage: $0 <lock_dir> <command> [args...]" >&2; exit 2; }

while ! mkdir "$lock" 2>/dev/null; do
  owner=$(cat "$lock/pid" 2>/dev/null || true)
  # Owner gone: remove the stale lock and retry at once. An empty pid file means the
  # owner is between mkdir and writing it: wait like for a live owner.
  if [[ -n "$owner" ]] && ! kill -0 "$owner" 2>/dev/null; then
    echo "e2e-lock: removing stale lock of PID $owner" >&2
    rm -rf "$lock"
    continue
  fi
  sleep 20
done
echo $$ > "$lock/pid"
trap 'rm -rf "$lock"' EXIT

"$@"
