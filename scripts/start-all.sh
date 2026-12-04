#!/usr/bin/env bash
# One command to run everything: pnpm start:all
# 1) installs deps if missing  2) creates .env files from examples  3) starts Redis + NATS (docker)  4) runs server + client
set -euo pipefail
cd "$(dirname "$0")/.."

[ -d node_modules ] || { echo "▶ Installing dependencies…"; pnpm install; }

for app in server client; do
  env="apps/$app/.env"
  if [ ! -f "$env" ] && [ -f "apps/$app/.env.example" ]; then
    cp "apps/$app/.env.example" "$env"
    echo "▶ Created $env from .env.example — fill in secrets (e.g. MONGODB_URI_DEV) if needed."
  fi
done

# Point the server at local infra when the values are blank
srv=apps/server/.env
if grep -qE '^NATS_URLS=\s*$' "$srv"; then
  sed -i.bak 's|^NATS_URLS=.*|NATS_URLS=nats://localhost:4222|' "$srv" && rm -f "$srv.bak"
fi

echo "▶ Starting Redis + NATS…"
docker compose up -d --wait redis nats

echo "▶ Starting server (:5065) + client (:3065)…"
exec pnpm dev
