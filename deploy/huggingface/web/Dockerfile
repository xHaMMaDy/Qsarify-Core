FROM node:22-bookworm-slim AS frontend
WORKDIR /build/web
RUN npm install -g pnpm@10.15.0
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY frontend/ ./
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_ALLOW_TRUSTED_MODEL_UPLOAD=false NEXT_PUBLIC_ENABLE_CLIENT_TELEMETRY=false
RUN pnpm build

FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends nginx tini ca-certificates libgomp1 libglib2.0-0 libsm6 libxext6 libxrender1 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /srv
COPY backend/requirements-lock.txt /tmp/requirements.txt
RUN python -m pip install --no-cache-dir --only-binary=:all: -r /tmp/requirements.txt
COPY --from=frontend /usr/local/bin/node /usr/local/bin/node
COPY --from=frontend --chown=1000:1000 /build/web/.next/standalone ./web
COPY --from=frontend --chown=1000:1000 /build/web/.next/static ./web/.next/static
COPY --from=frontend --chown=1000:1000 /build/web/public ./web/public
COPY --chown=1000:1000 backend/ ./backend/
COPY docker/start.sh ./start.sh
COPY docker/storage_check.py ./storage_check.py
COPY docker/nginx.conf /etc/nginx/qsarify.conf
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 FLASK_ENV=production NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 \
    MPLCONFIGDIR=/tmp/qsarify/matplotlib QSARIFY_RUNTIME_DIR=/tmp/qsarify \
    QSARIFY_BACKEND_HOST=127.0.0.1 QSARIFY_BACKEND_PORT=5051 \
    FLASK_BASE=http://127.0.0.1:5051 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
USER 1000:1000
EXPOSE 7860
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["/bin/bash", "/srv/start.sh"]
