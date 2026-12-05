#!/usr/bin/env bash
# Deploys the API, then the web app, to Scaleway Serverless Containers and checks that both
# answer. A container is created on its first deployment and updated afterwards.
#
# Required: the scw CLI configured, and these variables:
#   ENVIRONMENT                 preview | production
#   API_IMAGE, WEB_IMAGE        image references in the Scaleway registry
#   DATABASE_URL                Postgres URL of this environment
#   BETTER_AUTH_SECRET          signs the API's session cookies (32 characters or more)
#   SCW_CONTAINER_NAMESPACE_ID  Serverless Containers namespace
#   SCW_TEM_SECRET_KEY          API key sending the emails (Transactional Email only)
#   SCW_TEM_PROJECT_ID          Scaleway project of Transactional Email
#   EMAIL_FROM                  sender address, on a domain verified in Transactional Email
# Optional: NAME_SUFFIX (-pr-42 for a preview), SENTRY_DSN, SENTRY_RELEASE,
#   SENTRY_TRACES_SAMPLE_RATE.
# Writes api_url and web_url to $GITHUB_OUTPUT when it is set.
set -euo pipefail

BETTER_AUTH_SECRET=${BETTER_AUTH_SECRET:-}
SCW_TEM_SECRET_KEY=${SCW_TEM_SECRET_KEY:-}
SCW_TEM_PROJECT_ID=${SCW_TEM_PROJECT_ID:-}
EMAIL_FROM=${EMAIL_FROM:-}

# Public URL of an existing container, or nothing on its first deployment.
# Called inside $(...), where set -e does not apply: every failure returns explicitly.
endpoint_of() {
  local endpoint
  endpoint=$(scw container container list namespace-id="$SCW_CONTAINER_NAMESPACE_ID" name="$1" -o json |
    jq -r --arg name "$1" '.[] | select(.name == $name) | .public_endpoint // empty') || return 1
  [[ -z $endpoint || $endpoint == http* ]] || endpoint="https://$endpoint"
  echo "$endpoint"
}

# Creates or updates the container, waits until it is ready, then prints its URL.
# Called inside $(...), where set -e does not apply: every failure returns explicitly.
upsert() {
  local name=$1 id json endpoint
  shift
  id=$(scw container container list namespace-id="$SCW_CONTAINER_NAMESPACE_ID" name="$name" -o json |
    jq -r --arg name "$name" '.[] | select(.name == $name) | .id') || return 1
  if [[ -z $id ]]; then
    json=$(scw container container create namespace-id="$SCW_CONTAINER_NAMESPACE_ID" name="$name" "$@" --wait -o json) || return 1
  else
    json=$(scw container container update "$id" "$@" --wait -o json) || return 1
  fi
  endpoint=$(jq -r '.public_endpoint // empty' <<<"$json")
  if [[ -z $endpoint ]]; then
    echo "No public endpoint for $name" >&2
    return 1
  fi
  [[ $endpoint == http* ]] || endpoint="https://$endpoint"
  echo "$endpoint"
}

# A container scaled to zero takes a few seconds to start, and so does a suspended database:
# retry for about two minutes.
check() {
  echo "Checking $1"
  curl --fail --silent --show-error --output /dev/null --max-time 30 \
    --retry 12 --retry-delay 10 --retry-all-errors "$1"
}

# Fails here, before any change, rather than with an API that cannot start (it requires 32
# characters). deploy.yml runs the same check before touching the database.
if (( ${#BETTER_AUTH_SECRET} < 32 )); then
  echo "BETTER_AUTH_SECRET must be set, with at least 32 characters: see docs/deploy.md" >&2
  exit 1
fi
# Same for email sending: without it, the API refuses to start (sign-up would be impossible).
if [[ -z $SCW_TEM_SECRET_KEY || -z $SCW_TEM_PROJECT_ID || -z $EMAIL_FROM ]]; then
  echo "SCW_TEM_SECRET_KEY, SCW_TEM_PROJECT_ID and EMAIL_FROM must be set: see docs/deploy.md" >&2
  exit 1
fi

suffix=${NAME_SUFFIX:-}
# Scaled to zero when idle: no traffic, no cost. The first request after a pause is slower.
common=(port=8080 min-scale=0 max-scale=1 privacy=public
  environment-variables.SENTRY_ENVIRONMENT="$ENVIRONMENT")
[[ -z ${SENTRY_RELEASE:-} ]] || common+=(environment-variables.SENTRY_RELEASE="$SENTRY_RELEASE")
[[ -z ${SENTRY_TRACES_SAMPLE_RATE:-} ]] ||
  common+=(environment-variables.SENTRY_TRACES_SAMPLE_RATE="$SENTRY_TRACES_SAMPLE_RATE")
[[ -z ${SENTRY_DSN:-} ]] || common+=(secret-environment-variables.SENTRY_DSN="$SENTRY_DSN")

# The scw CLI pinned in deploy.yml (v2.68.0) reads memory-limit-bytes as a size in G or GB
# only (scaleway-cli#6933): 1G is the smallest round value it accepts. Use raw bytes (256 MB
# for the API, 512 MB for the web app) once a release includes scaleway-cli#6965.
api=(image="$API_IMAGE" memory-limit-bytes=1G
  secret-environment-variables.DATABASE_URL="$DATABASE_URL"
  secret-environment-variables.BETTER_AUTH_SECRET="$BETTER_AUTH_SECRET"
  secret-environment-variables.SCW_TEM_SECRET_KEY="$SCW_TEM_SECRET_KEY"
  environment-variables.SCW_TEM_PROJECT_ID="$SCW_TEM_PROJECT_ID"
  environment-variables.EMAIL_FROM="$EMAIL_FROM")
# The verification emails link to the web app, deployed after the API. On the web app's first
# deployment its URL is not known yet: the API, which refuses to start without WEB_URL in
# production, gets a placeholder (a fresh environment has no user to email), then is updated
# once more with the real URL once the web container exists.
first_web_url=$(endpoint_of "payli-web$suffix")
api+=(environment-variables.WEB_URL="${first_web_url:-https://web-not-deployed-yet.invalid}")
api_count=${#api[@]}
# Better Auth must know its public https URL: behind Scaleway's proxy it would infer http://
# from the request and refuse, as a cross-site request, the web app's https Origin (403).
# The URL is only known once the container exists: a first deployment updates it once more.
api_url=$(endpoint_of "payli-api$suffix")
if [[ -n $api_url ]]; then
  api_url=$(upsert "payli-api$suffix" "${common[@]}" "${api[@]}" \
    environment-variables.BETTER_AUTH_URL="$api_url")
else
  api_url=$(upsert "payli-api$suffix" "${common[@]}" "${api[@]}")
  api_url=$(upsert "payli-api$suffix" "${common[@]}" "${api[@]}" \
    environment-variables.BETTER_AUTH_URL="$api_url")
fi
check "$api_url/health"

web_url=$(upsert "payli-web$suffix" "${common[@]}" image="$WEB_IMAGE" \
  memory-limit-bytes=1G \
  environment-variables.API_URL="$api_url")
check "$web_url"

if [[ -z $first_web_url ]]; then
  api[api_count - 1]=environment-variables.WEB_URL="$web_url"
  api_url=$(upsert "payli-api$suffix" "${common[@]}" "${api[@]}" \
    environment-variables.BETTER_AUTH_URL="$api_url")
  check "$api_url/health"
fi

echo "API: $api_url"
echo "Web: $web_url"
if [[ -n ${GITHUB_OUTPUT:-} ]]; then
  {
    echo "api_url=$api_url"
    echo "web_url=$web_url"
  } >>"$GITHUB_OUTPUT"
fi
