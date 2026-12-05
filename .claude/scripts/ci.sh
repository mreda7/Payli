#!/usr/bin/env bash
# Deterministic GitHub plumbing for the /ci command.
# Claude does the judgment (root cause, fix); this script only lists checks, waits,
# extracts failed logs and reruns, and returns compact JSON.
#
# Usage:
#   ci.sh checks     <pr>                   every check on the PR head, as JSON
#   ci.sh wait       <pr> [timeout_min]     block until every CI check on the head is done
#                                           exit 0: all passed, 3: at least one failed or
#                                           was cancelled, 8: timeout
#   ci.sh failed-log <run_id> [lines]       tail of the failed steps of a run, per job
#   ci.sh rerun      <run_id>               rerun the failed jobs of a run (infra errors only)
#
# The "CodeRabbit" check is listed by `checks` but ignored by `wait`: /coderabbit owns it.
# "skipping" checks (Preview / Production on a PR, or after a failed dependency) never
# count as failures.
set -euo pipefail

cmd="${1:-}"; shift || true
REVIEW_CHECK="CodeRabbit"

# All checks on the PR head. `gh pr checks` exits 8 while some are pending and 1 when
# some failed: both still print the JSON, so only an empty output is an error.
# required: the branch has no required checks (private repo on GitHub Free), so every
# check counts as required unless branch protection lists some.
checks_json() {
  local pr="$1" all req
  all=$(gh pr checks "$pr" --json name,bucket,state,workflow,link 2>/dev/null || true)
  [[ -n "$all" ]] || all='[]'
  req=$(gh pr checks "$pr" --required --json name 2>/dev/null || true)
  [[ "$req" == \[* ]] || req='[]'
  jq --argjson req "$req" --arg review "$REVIEW_CHECK" '
    ($req | map(.name)) as $names
    | map({name, workflow, bucket, state, link,
           run_id: ((.link | capture("/actions/runs/(?<r>[0-9]+)") | .r) // null),
           job_id: ((.link | capture("/job/(?<j>[0-9]+)") | .j) // null),
           required: (if ($names | length) == 0 then .bucket != "skipping"
                      else (.name | IN($names[])) end),
           owner: (if .name == $review then "coderabbit" else "ci" end)})' <<<"$all"
}

summary() {
  jq '{total: length,
       ci: (map(select(.owner == "ci")) | group_by(.bucket)
            | map({key: .[0].bucket, value: length}) | from_entries),
       failed: [.[] | select(.owner == "ci" and (.bucket == "fail" or .bucket == "cancel"))
                | {name, run_id, job_id}],
       pending: [.[] | select(.owner == "ci" and .bucket == "pending") | .name],
       all_required_passed: ([.[] | select(.required)] | all(.bucket == "pass"))}'
}

case "$cmd" in
  checks)
    pr="$1"
    sha=$(gh pr view "$pr" --json headRefOid --jq .headRefOid)
    c=$(checks_json "$pr")
    jq -n --arg sha "$sha" --argjson c "$c" --argjson s "$(summary <<<"$c")" \
      '{head: $sha, summary: $s, checks: $c}'
    ;;

  wait)
    # Waits until every CI check of the current head is done. The head is re-read on
    # each poll, so a push made meanwhile (by /coderabbit) is followed. Right after a
    # push GitHub may not have registered the new runs yet: an empty CI list, or no
    # check run on the new head, counts as pending.
    pr="$1"; timeout_min="${2:-30}"
    deadline=$(( $(date +%s) + timeout_min * 60 ))
    while :; do
      sha=$(gh pr view "$pr" --json headRefOid --jq .headRefOid)
      # Internal errors exit 1, never 3 or 8, so they cannot pass for a CI verdict.
      c=$(checks_json "$pr") || { echo '{"error": "cannot read checks"}'; exit 1; }
      s=$(summary <<<"$c") || { echo '{"error": "cannot summarize checks"}'; exit 1; }
      ci_count=$(jq '[.[] | select(.owner == "ci")] | length' <<<"$c")
      registered=$(gh api "repos/{owner}/{repo}/commits/$sha/check-runs" --jq .total_count) ||
        { echo '{"error": "cannot read check runs"}'; exit 1; }
      if (( ci_count > 0 && registered > 0 )) && [[ "$(jq '.pending | length' <<<"$s")" == "0" ]]; then
        jq -n --arg sha "$sha" --argjson s "$s" '{head: $sha, summary: $s}'
        [[ "$(jq '.failed | length' <<<"$s")" == "0" ]] && exit 0
        exit 3
      fi
      if (( $(date +%s) >= deadline )); then
        jq -n --arg sha "$sha" --argjson s "$s" '{head: $sha, summary: $s, timeout: true}'
        exit 8
      fi
      sleep 30
    done
    ;;

  failed-log)
    # `gh run view --log-failed` prints "job<TAB>step<TAB>timestamp line". Strip the
    # timestamps and ANSI colours, then keep the last <lines> lines of each failed job:
    # the failing step and its error are at the end.
    run="$1"; lines="${2:-150}"
    gh run view "$run" --log-failed |
      sed -E $'s/\x1b\\[[0-9;]*m//g; s/^\xef\xbb\xbf//' |
      jq -R -s --argjson n "$lines" '
        split("\n") | map(select(length > 0) | split("\t")
          | {job: .[0], step: .[1],
             line: (.[2:] | join("\t") | sub("^\\S+Z ?"; ""))})
        | group_by(.job)
        | map({job: .[0].job,
               failed_step: (last | .step),
               log: (.[-$n:] | map(.line) | join("\n"))})'
    ;;

  rerun)
    gh run rerun "$1" --failed
    ;;

  *)
    sed -n '2,/^set -euo/p' "$0" | sed '$d'; exit 2
    ;;
esac
