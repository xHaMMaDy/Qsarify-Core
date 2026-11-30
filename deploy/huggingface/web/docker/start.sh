#!/bin/bash
set -euo pipefail

if [ "${QSARIFY_STAGING_STORAGE_CHECK:-}" = "1" ]; then
    python /srv/storage_check.py
fi

cd /srv/backend
python run.py &
backend=$!
processes=("$backend")

if [ "${QSARIFY_QUEUE_WORKERS:-}" = "1" ]; then
    python -m jobs.run_workspace_training_worker --loop --limit 1 --poll-seconds 15 &
    processes+=("$!")
    python -m jobs.run_workspace_collection_worker --loop --limit 1 --poll-seconds 15 &
    processes+=("$!")
fi

cd /srv/web
HOSTNAME=127.0.0.1 PORT=3000 node server.js &
processes+=("$!")

nginx -c /etc/nginx/qsarify.conf -g 'daemon off;' &
processes+=("$!")

shutdown() {
    kill -TERM "${processes[@]}" 2>/dev/null || true
    wait "${processes[@]}" 2>/dev/null || true
}
trap shutdown EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
wait -n "${processes[@]}"
