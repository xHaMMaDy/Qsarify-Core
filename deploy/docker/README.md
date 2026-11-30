# VPS Docker deployment

QSARify is split into three application containers:

- `frontend`: Next.js standalone production server;
- `backend`: Flask/Waitress API and prediction service;
- `training-worker`: durable Supabase-backed worker using the same backend image
  and shared runtime volume.

Supabase remains the managed database/auth/storage service. The optional Caddy
profile terminates HTTPS and proxies the frontend; the backend is not exposed
publicly.

## First setup

```bash
cp deploy/docker/vps.env.example deploy/docker/vps.env
# edit deploy/docker/vps.env; do not commit it
docker compose --env-file deploy/docker/vps.env \
  -f deploy/docker/docker-compose.vps.yml build
docker compose --env-file deploy/docker/vps.env \
  -f deploy/docker/docker-compose.vps.yml up -d
```

With the domain pointed at the VPS, enable HTTPS:

```bash
docker compose --env-file deploy/docker/vps.env \
  -f deploy/docker/docker-compose.vps.yml --profile proxy up -d
```

## Operations

```bash
docker compose --env-file deploy/docker/vps.env -f deploy/docker/docker-compose.vps.yml ps
docker compose --env-file deploy/docker/vps.env -f deploy/docker/docker-compose.vps.yml logs -f training-worker
docker compose --env-file deploy/docker/vps.env -f deploy/docker/docker-compose.vps.yml pull
```

Before production use, configure VPS firewall rules, backups, log retention,
container resource limits, process supervision, provider budget alerts, and a
rollback procedure. This compose file is a deployment artifact; it does not
deploy anything by itself.

## Personal-PC lightweight profile

For local development with limited bandwidth, use the dev profile instead of
the production images. It uses slim base images, mounts the source tree, and
persists `node_modules`, the pnpm store, and the Python virtualenv in named
Docker volumes. Dependencies are downloaded on the first run and reused later.

```bash
cp deploy/docker/dev.env.example deploy/docker/dev.env
# edit deploy/docker/dev.env; do not commit it
docker compose --env-file deploy/docker/dev.env \
  -f deploy/docker/docker-compose.dev.yml build
docker compose --env-file deploy/docker/dev.env \
  -f deploy/docker/docker-compose.dev.yml up
```

This profile prioritizes source editing and bandwidth reuse over immutable
dependency packaging; use the VPS profile for production.

## VPS bootstrap-image profile

If you want to upload small images and let the VPS download dependencies, use
`docker-compose.vps-bootstrap.yml`. It packages the source code and slim base
runtime only. On the VPS, the first start installs Python/pnpm dependencies
into persistent named volumes; later restarts reuse those volumes.

Build and export the bootstrap images locally:

```bash
docker compose --env-file deploy/docker/vps.env \
  -f deploy/docker/docker-compose.vps-bootstrap.yml build
docker save qsarify-frontend:bootstrap qsarify-backend:bootstrap \
  qsarify-training-worker:bootstrap | gzip > qsarify-bootstrap-images.tar.gz
```

Copy the image archive, this compose file, `Caddyfile`, and the separately
managed `vps.env` to the VPS, then run:

```bash
gunzip -c qsarify-bootstrap-images.tar.gz | docker load
docker compose --env-file vps.env \
  -f docker-compose.vps-bootstrap.yml up -d
```

The first startup consumes VPS bandwidth while installing dependencies and
building the Next.js production bundle. Do not delete the named dependency
volumes unless you intentionally want to reinstall everything.
