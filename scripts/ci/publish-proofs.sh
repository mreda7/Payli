#!/usr/bin/env bash
# Publishes the E2E proofs of a pull request (captures and axe reports written by
# apps/web/e2e/proof.ts): pushes the PNGs to the orphan `proofs` branch, under
# pr-<number>/<sha>/, then creates or updates the "E2E proofs" comment. No report: nothing.
#
# Usage: publish-proofs.sh <proof dir> <pr> <head sha>
# Run from the repository checkout (actions/checkout credentials push the branch).
# Required: GH_TOKEN, GITHUB_REPOSITORY, RUNNER_TEMP.
set -euo pipefail

dir=$1 pr=$2 sha=$3
repo_root=$(git rev-parse --show-toplevel)
marker='<!-- e2e-proofs -->'
prefix="pr-$pr/$sha"

if ! compgen -G "$dir/*.json" >/dev/null; then
  echo "No screen captured: nothing to publish."
  exit 0
fi

# Another pull request can push to `proofs` at the same time: on a rejected push, start
# again from the new tip (only new files are added, so nothing is lost).
work="$RUNNER_TEMP/proofs-branch"
for attempt in 1 2 3; do
  git worktree remove --force "$work" 2>/dev/null || true
  if git ls-remote --exit-code --heads origin proofs >/dev/null; then
    git fetch --quiet --depth=1 origin proofs
    git worktree add --quiet --detach "$work" FETCH_HEAD
  else
    git worktree add --quiet --detach "$work"
    git -C "$work" checkout --quiet --orphan proofs
    git -C "$work" rm -rq --cached .
    git -C "$work" clean -fdxq
  fi
  mkdir -p "$work/$prefix"
  rsync -a --include='*/' --include='*.png' --exclude='*' "$dir/" "$work/$prefix/"
  git -C "$work" add -A
  # A rerun at the same commit renders the same PNGs: nothing to push, the comment is still
  # refreshed.
  if git -C "$work" diff --cached --quiet; then
    break
  fi
  git -C "$work" -c user.name='github-actions[bot]' \
    -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit --quiet -m "proofs: PR #$pr at $sha"
  if git -C "$work" push --quiet origin HEAD:refs/heads/proofs; then
    break
  fi
  [[ $attempt -lt 3 ]] || {
    echo "Could not push to the proofs branch" >&2
    exit 1
  }
done

body="$RUNNER_TEMP/proofs-comment.md"
node "$repo_root/apps/web/e2e/proof-comment.ts" "$dir" \
  "https://github.com/$GITHUB_REPOSITORY/blob/proofs/$prefix" "$sha" >"$body"
"$repo_root/scripts/ci/pr-comment.sh" "$pr" "$marker" "$body"
