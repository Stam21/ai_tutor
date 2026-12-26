#!/usr/bin/env bash
# wait-for-deploy.sh <web url> <commit>: succeeds once <url>/api/health reports that commit.
set -euo pipefail
url=$1 sha=$2
if [ -z "$url" ]; then
  echo "::notice::No URL configured for this environment yet, so the deploy was not verified."
  exit 0
fi
for _ in $(seq "${TRIES:-80}"); do
  if curl -fsS --max-time 60 "$url/api/health" | grep -q "\"commit\":\"$sha\""; then
    echo "$url runs $sha"
    exit 0
  fi
  sleep "${DELAY:-15}"
done
echo "::error::$url does not report $sha"
exit 1
