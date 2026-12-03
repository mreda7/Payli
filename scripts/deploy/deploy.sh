#!/usr/bin/env bash
# Deploys the API, then the web app, to Scaleway Serverless Containers and checks that both
# answer. A container is created on its first deployment and updated afterwards.
#
# Required: the scw CLI configured, and these variables:
#   ENVIRONMENT                 preview | production
#   API_IMAGE, WEB_IMAGE        image references in the Scaleway registry
#   DATABASE_URL                Postgres URL of this environment
#   SCW_CONTAINER_NAMESPACE_ID  Serverless Containers namespace
# Optional: NAME_SUFFIX (-pr-42 for a preview), SENTRY_DSN, SENTRY_RELEASE,
#   SENTRY_TRACES_SAMPLE_RATE.
# Writes api_url and web_url to $GITHUB_OUTPUT when it is set.
set -euo pipefail

# Creates or updates the container, waits until it is ready, then prints its URL.
upsert() {
  local name=$1 id json endpoint
  shift
  id=$(scw container container list namespace-id="$SCW_CONTAINER_NAMESPACE_ID" name="$name" -o json |
    jq -r --arg name "$name" '.[] | select(.name == $name) | .id')
  if [[ -z $id ]]; then
    json=$(scw container container create namespace-id="$SCW_CONTAINER_NAMESPACE_ID" name="$name" "$@" --wait -o json)
  else
    json=$(scw container container update "$id" "$@" --wait -o json)
  fi
  endpoint=$(jq -r '.public_endpoint' <<<"$json")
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

suffix=${NAME_SUFFIX:-}
# Scaled to zero when idle: no traffic, no cost. The first request after a pause is slower.
common=(port=8080 min-scale=0 max-scale=1 privacy=public
  environment-variables.SENTRY_ENVIRONMENT="$ENVIRONMENT")
[[ -z ${SENTRY_RELEASE:-} ]] || common+=(environment-variables.SENTRY_RELEASE="$SENTRY_RELEASE")
[[ -z ${SENTRY_TRACES_SAMPLE_RATE:-} ]] ||
  common+=(environment-variables.SENTRY_TRACES_SAMPLE_RATE="$SENTRY_TRACES_SAMPLE_RATE")
[[ -z ${SENTRY_DSN:-} ]] || common+=(secret-environment-variables.SENTRY_DSN="$SENTRY_DSN")

api_url=$(upsert "payli-api$suffix" "${common[@]}" image="$API_IMAGE" \
  memory-limit-bytes=268435456 \
  secret-environment-variables.DATABASE_URL="$DATABASE_URL")
check "$api_url/health"

web_url=$(upsert "payli-web$suffix" "${common[@]}" image="$WEB_IMAGE" \
  memory-limit-bytes=536870912 \
  environment-variables.API_URL="$api_url")
check "$web_url"

echo "API: $api_url"
echo "Web: $web_url"
if [[ -n ${GITHUB_OUTPUT:-} ]]; then
  {
    echo "api_url=$api_url"
    echo "web_url=$web_url"
  } >>"$GITHUB_OUTPUT"
fi
