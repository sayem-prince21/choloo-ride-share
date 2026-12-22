#!/bin/sh
# Prints the edge image tag for a commit: a hash of everything the image is built from
# (Nginx config, the admin app, shared packages, dependency lock). Same inputs, same tag,
# so deploying an API-only change leaves the edge container running.
set -eu
cd "$(dirname "$0")/../.."
COMMIT="${1:-HEAD}"
# Not a commit (e.g. a test tag): use what is checked out.
git rev-parse --verify -q "$COMMIT^{commit}" > /dev/null || COMMIT=HEAD
hash=$(git ls-tree -r "$COMMIT" -- infra/nginx apps/admin packages package-lock.json package.json \
  | sha256sum | cut -c1-16)
echo "edge-$hash"
