#!/usr/bin/env bash
# Serializes local E2E runs across the ticket sessions of one user story (/implement-us).
# Their worktrees share the E2E ports and database (apps/web/e2e/env.ts), so two runs at
# once would collide. The lock is an OS lock (flock) on <lock_file>, taken through perl
# (shipped with macOS and Ubuntu, unlike the flock command): later runs wait for it, and
# the kernel releases it when the command and the processes that inherited it exit,
# including a killed session. No PID file, no stale lock to reclaim.
#
# Usage: e2e-lock.sh <lock_file> <command> [args...]
#   e.g. e2e-lock.sh /tmp/story/e2e.lock pnpm test:e2e
# Exit code: the command's own.
set -euo pipefail

lock="${1:?lock file required}"; shift
(( $# > 0 )) || { echo "usage: $0 <lock_file> <command> [args...]" >&2; exit 2; }

# $^F raised so that the lock descriptor is not closed on exec: the command holds it.
exec perl -MFcntl=:flock -e '
  $^F = 255;
  my $path = shift @ARGV;
  open(my $fh, ">>", $path) or die "e2e-lock: cannot open $path: $!\n";
  flock($fh, LOCK_EX) or die "e2e-lock: cannot lock $path: $!\n";
  exec { $ARGV[0] } @ARGV or die "e2e-lock: cannot run $ARGV[0]: $!\n";
' "$lock" "$@"
