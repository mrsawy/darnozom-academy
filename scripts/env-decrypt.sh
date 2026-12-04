#!/usr/bin/env bash
# Restores .env.production from secrets/env.production.age.
# Private key: $AGE_KEY (CI) or the git-ignored .env.age-key file (local).
set -euo pipefail
cd "$(dirname "$0")/.."
keyfile=.env.age-key
if [ -n "${AGE_KEY:-}" ]; then
  keyfile=$(mktemp)
  trap 'rm -f "$keyfile"' EXIT
  printf '%s\n' "$AGE_KEY" > "$keyfile"
fi
(umask 077; age -d -i "$keyfile" -o .env.production secrets/env.production.age)
echo "decrypted secrets/env.production.age -> .env.production"
