#!/usr/bin/env bash
# Deterministic GitHub plumbing for the /coderabbit command.
# Claude does the judgment (is the finding valid? how to fix it?); this script only
# fetches, waits, replies and resolves, and returns compact JSON instead of raw HTML.
#
# Usage:
#   coderabbit.sh state   <pr>                 PR head, review decision, CodeRabbit status
#   coderabbit.sh threads <pr>                 unresolved CodeRabbit threads, as JSON
#   coderabbit.sh review  <pr>                 nitpick / outside-diff sections of the latest review
#   coderabbit.sh wait    <pr> [timeout_min]   block until CodeRabbit has reviewed the PR head
#   coderabbit.sh reply   <thread_id> <body_file>
#   coderabbit.sh resolve <thread_id>
set -euo pipefail

BOT="coderabbitai"
cmd="${1:-}"; shift || true

repo() { gh repo view --json nameWithOwner --jq .nameWithOwner; }

# CodeRabbit publishes a check run named "CodeRabbit" on each reviewed commit
# (reviews.commit_status: true). status: queued | in_progress | completed, or "missing"
# while CodeRabbit has not started on that commit yet.
status_of() {
  gh api "repos/$(repo)/commits/$1/check-runs?check_name=CodeRabbit" \
    --jq '(.check_runs[0] // {}) | {status: (.status // "missing"), conclusion, summary: .output.title}'
}

case "$cmd" in
  state)
    pr="$1"
    info=$(gh pr view "$pr" --json headRefOid,reviewDecision,state,url)
    sha=$(jq -r .headRefOid <<<"$info")
    jq --argjson st "$(status_of "$sha")" '. + {coderabbit: $st}' <<<"$info"
    ;;

  threads)
    pr="$1"
    r=$(repo)
    gh api graphql -F owner="${r%/*}" -F name="${r#*/}" -F pr="$pr" -f query='
      query($owner: String!, $name: String!, $pr: Int!) {
        repository(owner: $owner, name: $name) {
          pullRequest(number: $pr) {
            reviewThreads(first: 100) {
              nodes {
                id isResolved isOutdated path line originalLine
                comments(first: 50) { nodes { author { login } body createdAt url } }
              }
            }
          }
        }
      }' | jq --arg bot "$BOT" '
      def strip: gsub("<!--[\\s\\S]*?-->"; "") | gsub("<details>[\\s\\S]*?</details>"; "")
                 | gsub("<[^>]+>"; "") | gsub("\n{3,}"; "\n\n") | gsub("^\\s+|\\s+$"; "");
      [ .data.repository.pullRequest.reviewThreads.nodes[]
        | select(.isResolved | not)
        | select(.comments.nodes[0].author.login == $bot)
        | .comments.nodes as $c
        | ($c[0].body) as $b
        | {
            thread_id: .id,
            path, line: (.line // .originalLine),
            outdated: .isOutdated,
            url: $c[0].url,
            severity: (($b | capture("alt=\"\"></picture> (?<s>[A-Za-z]+)\\*\\*") | .s) // "unknown"),
            title: (($b | capture("\n\\*\\*(?<t>[^*<][^\n]*?)\\*\\*\n") | .t) // null),
            agent_prompt: (($b | capture("ai-agent-prompt:start[\\s\\S]*?```\\n(?<p>[\\s\\S]*?)\\n```") | .p) // null),
            comment: ($b | strip),
            replies: [ $c[1:][] | { author: .author.login, body: (.body | strip | .[0:1500]) } ]
          } ]'
    ;;

  review)
    # Findings that are not threads: nitpicks and comments outside the diff range,
    # listed in the body of the latest CodeRabbit review.
    pr="$1"
    gh api "repos/$(repo)/pulls/$pr/reviews" --paginate \
      --jq "[.[] | select(.user.login | startswith(\"$BOT\"))] | last | {commit: .commit_id, state, body}" |
      jq -r '
        "commit: \(.commit)  state: \(.state)",
        (.body | gsub("<!--[\\s\\S]*?-->"; "") | gsub("<[^>]+>"; "")
         | [ scan("(?s)((?:Nitpick comments|Outside diff range comments|Duplicate comments)[^\n]*\n.*?)(?=\n(?:Nitpick comments|Outside diff range comments|Duplicate comments|Review details)|$)") | .[0] ]
         | if length == 0 then "(no nitpick / outside-diff sections)" else join("\n\n") end)'
    ;;

  wait)
    # Waits until CodeRabbit has reviewed the current head: its check run on the head
    # commit is "completed". The check run is the only signal that also covers a review
    # with no new finding (no review event is submitted then).
    pr="$1"; timeout_min="${2:-30}"
    deadline=$(( $(date +%s) + timeout_min * 60 ))
    while :; do
      sha=$(gh pr view "$pr" --json headRefOid --jq .headRefOid)
      st=$(status_of "$sha")
      if [[ "$(jq -r .status <<<"$st")" == "completed" ]]; then
        jq -n --arg sha "$sha" --argjson st "$st" '{head: $sha, coderabbit: $st}'
        exit 0
      fi
      if (( $(date +%s) >= deadline )); then
        jq -n --arg sha "$sha" --argjson st "$st" '{head: $sha, coderabbit: $st, timeout: true}'
        exit 8
      fi
      sleep 30
    done
    ;;

  reply)
    thread="$1"; body_file="$2"
    gh api graphql -F thread="$thread" -F body=@"$body_file" -f query='
      mutation($thread: ID!, $body: String!) {
        addPullRequestReviewThreadReply(input: {pullRequestReviewThreadId: $thread, body: $body}) {
          comment { url }
        }
      }' --jq .data.addPullRequestReviewThreadReply.comment.url
    ;;

  resolve)
    thread="$1"
    gh api graphql -F thread="$thread" -f query='
      mutation($thread: ID!) {
        resolveReviewThread(input: {threadId: $thread}) { thread { isResolved } }
      }' --jq .data.resolveReviewThread.thread.isResolved
    ;;

  *)
    sed -n '2,13p' "$0"; exit 2
    ;;
esac
