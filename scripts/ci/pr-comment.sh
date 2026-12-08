#!/usr/bin/env bash
# Creates or updates the bot comment of a pull request that starts with a hidden marker, so
# that each job keeps its own comment (`gh pr comment --edit-last` would edit whichever bot
# comment came last).
#
# Usage: pr-comment.sh <pr> <marker> <body file>
# The body file must start with the marker. Required: GH_TOKEN, GITHUB_REPOSITORY.
set -euo pipefail

pr=$1 marker=$2 body_file=$3
[[ $(head -n 1 "$body_file") == "$marker"* ]] || {
  echo "The body does not start with $marker" >&2
  exit 2
}

# The marker goes to jq as data (--arg), never pasted into the filter.
id=$(gh api --paginate "repos/$GITHUB_REPOSITORY/issues/$pr/comments" |
  jq -rs --arg marker "$marker" \
    'add // [] | .[] | select(.user.login == "github-actions[bot]" and (.body | startswith($marker))) | .id' |
  head -n 1)

if [[ -n $id ]]; then
  gh api -X PATCH "repos/$GITHUB_REPOSITORY/issues/comments/$id" -F "body=@$body_file" >/dev/null
  echo "Updated comment $id"
else
  gh api "repos/$GITHUB_REPOSITORY/issues/$pr/comments" -F "body=@$body_file" >/dev/null
  echo "Created a comment"
fi
