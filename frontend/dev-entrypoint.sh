#!/bin/sh
set -eu

lock_hash=$(sha256sum /workspace/pnpm-lock.yaml | cut -d ' ' -f 1)
if [ ! -f /workspace/node_modules/.modules.yaml ] || [ ! -f /workspace/node_modules/.qsarify-lock-hash ] || [ "$(cat /workspace/node_modules/.qsarify-lock-hash)" != "$lock_hash" ]; then
  pnpm install --frozen-lockfile
  printf '%s' "$lock_hash" > /workspace/node_modules/.qsarify-lock-hash
fi

if [ "${QSARIFY_FRONTEND_PRODUCTION:-false}" = "true" ]; then
  if [ ! -f /workspace/.next/BUILD_ID ]; then
    pnpm build
  fi
fi

exec "$@"
