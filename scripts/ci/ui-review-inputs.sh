#!/usr/bin/env bash
# Gathers what the UI and UX reviewers expect (docs/agents/review-format.md § Ce que reçoit le
# relecteur) for the `ui-review` CI job: the diff of the pull request, the list of changed
# files, the base version of each changed rule file, and the Linear ticket named by the branch.
#
# Usage: ui-review-inputs.sh <output dir>
# Required: BASE_SHA, HEAD_SHA, BRANCH (head branch of the pull request), LINEAR_API_KEY.
# Run from a full checkout (fetch-depth: 0). Writes, in <output dir>: diff.patch, files.txt,
# ticket.md and base-rules/<path> for each changed rule file.
set -euo pipefail

out=$1
: "${BASE_SHA:?}" "${HEAD_SHA:?}" "${BRANCH:?}"
[[ -n ${LINEAR_API_KEY:-} ]] || {
  echo "::error::Set the LINEAR_API_KEY secret: the reviewers need the ticket (docs/deploy.md)"
  exit 1
}
mkdir -p "$out/base-rules"

# Same exclusions as /review: generated files are not reviewed.
git diff "$BASE_SHA...$HEAD_SHA" -- . ':(exclude)pnpm-lock.yaml' \
  ':(exclude)packages/db/migrations/meta' >"$out/diff.patch"
# -z gives raw paths: git quotes non-ASCII names otherwise, and a quoted rule file would not
# match below. files.txt is the readable list for the reviewers.
changed="$out/files.z"
git diff -z --no-renames --name-only "$BASE_SHA...$HEAD_SHA" >"$changed"
tr '\0' '\n' <"$changed" >"$out/files.txt"

# A rule applies as written at the base of the diff: the reviewers read these copies instead
# of the files of the checkout (same rule list as /review, Étape 0).
base=$(git merge-base "$BASE_SHA" "$HEAD_SHA")
while IFS= read -r -d '' f; do
  case "$f" in
    AGENTS.md | */AGENTS.md | docs/agents/* | .claude/shared/common-rules.md | \
      docs/design-system.md | docs/outillage-agentique.md)
      if git cat-file -e "$base:$f" 2>/dev/null; then
        mkdir -p "$out/base-rules/$(dirname "$f")"
        git show "$base:$f" >"$out/base-rules/$f"
      fi
      ;;
  esac
done <"$changed"
rm -f "$changed"

# The Linear identifier is the bon-<n> of the branch name (/implement names the branches).
id=$(grep -oiE 'bon-[0-9]+' <<<"$BRANCH" | head -n 1 | tr '[:lower:]' '[:upper:]') || true
[[ -n $id ]] || {
  echo "::error::No Linear identifier (bon-<n>) in the branch name $BRANCH"
  exit 1
}
query='query($id: String!) { issue(id: $id) { identifier title description } }'
# The key goes through a header file, never on the command line (visible in the process list).
headers=$(mktemp)
printf 'Authorization: %s\nContent-Type: application/json\n' "$LINEAR_API_KEY" >"$headers"
response=$(jq -n --arg q "$query" --arg id "$id" '{query: $q, variables: {id: $id}}' |
  curl --fail --silent --show-error --max-time 30 -H @"$headers" --data @- \
    https://api.linear.app/graphql)
rm -f "$headers"
jq -er '.data.issue // error("not found") | "# \(.identifier) \(.title)\n\n\(.description // "")"' \
  <<<"$response" >"$out/ticket.md" || {
  echo "::error::Linear issue $id not found"
  exit 1
}
echo "Inputs for $id: $(wc -l <"$out/files.txt") changed files"
