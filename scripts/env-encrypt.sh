#!/usr/bin/env bash
# Encrypts .env.production (git-ignored) into secrets/env.production.age (safe to commit)
# using the public key in secrets/recipient.pub. Run after editing .env.production,
# then commit and push: the deploy workflow decrypts it and ships it to the server.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env.production ] || { echo "missing .env.production" >&2; exit 1; }
age -R secrets/recipient.pub -o secrets/env.production.age .env.production
echo "encrypted .env.production -> secrets/env.production.age"
