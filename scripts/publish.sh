#!/bin/sh
set -eu
if [ -z "${REGISTRY:-}" ] && [ -z "${IMAGE_NAMESPACE:-}" ] &&
   [ -z "${REGISTRY_USER:-}" ] && [ -z "${REGISTRY_PASSWORD:-}" ]; then
  echo 'Registry configuration absent. The verified image archive is the delivery artifact.'
  exit 0
fi
: "${REGISTRY:?Set KOTONOHA_REGISTRY}"
: "${IMAGE_NAMESPACE:?Set KOTONOHA_IMAGE_NAMESPACE}"
: "${REGISTRY_USER:?Set KOTONOHA_REGISTRY_USER}"
: "${REGISTRY_PASSWORD:?Set KOTONOHA_REGISTRY_PASSWORD}"
revision=$(git rev-parse --short=12 HEAD)
DOCKER_CONFIG=$(mktemp -d)
export DOCKER_CONFIG
trap 'docker logout "$REGISTRY" >/dev/null 2>&1 || true; rmdir "$DOCKER_CONFIG" 2>/dev/null || true' EXIT
printf '%s' "$REGISTRY_PASSWORD" | docker login "$REGISTRY" -u "$REGISTRY_USER" --password-stdin
for component in backend frontend; do
  target="$REGISTRY/$IMAGE_NAMESPACE/kotonoha-$component:$revision"
  docker tag "kotonoha-$component:local" "$target"
  docker push "$target"
done
